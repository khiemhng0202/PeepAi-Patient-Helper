import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Alert, NeedDetailId, NeedId } from "@peep/types";
import * as Haptics from "expo-haptics";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import {
  ApiError,
  callHelp,
  cancelGesture,
  getSignal,
  latestAlert,
  me,
  myAlert,
  setNeed,
  type MyAlert,
  type PatientSignal,
  type PatientWithHealth,
  type Session,
} from "./api";
import { UnsentCall } from "./Offline";
import { merge, restore, willRetry, type Pending } from "./outbox";
import { keepPatient, keptPatient } from "./storage";
import { NeedBoard } from "./NeedBoard";
import { CallProgress } from "./CallProgress";
import { SignalTrace } from "./SignalTrace";
import { SmartBot } from "./SmartBot";
import { EarsPill, useEars } from "./Ears";
import { FollowUp, VoiceCall, useSpeaker, type Plea, type Signal } from "./VoiceCall";
import { canSpeak, isSpeaking, loadJson, micInUse, onVoices, saveJson, say } from "./voice";
import { detailsOf } from "./voiceIntent";
import { needText as needLine, waitingNews } from "./voiceAnswers";
import { Button, Chip, Enter, Icon, Notice, PatternGlyph, type IconName, type Tone } from "./ui";

type Note = { tone: "ok" | "danger"; text: string };

async function buzz() {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    /* no-op on web */
  }
}

const hm = (ms: number) => new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

/** The sensor's one-line state. Unknown battery means the simulated sensor. */
function sensorState(h: PatientWithHealth["sensorHealth"], t: Strings): { tone: Tone; icon: IconName; label: string; lost: boolean } {
  if (h && h.connected === false) return { tone: "danger", icon: "offline", label: t.sensorLost, lost: true };
  if (h && h.batteryPct != null && h.batteryPct <= 15) return { tone: "warn", icon: "alert", label: `${t.sensorLow} ${h.batteryPct}%`, lost: false };
  if (h && h.connected && h.batteryPct != null) return { tone: "ok", icon: "check", label: `${t.sensorConnected} ${h.batteryPct}%`, lost: false };
  return { tone: "info", icon: "bell", label: t.sensorSim, lost: false };
}

export function PatientScreen({ session, t, onExpired }: { session: Session; t: Strings; onExpired?: () => void }) {
  const { token } = session;
  const [patient, setPatient] = useState<PatientWithHealth | null>(keptPatient);
  // A call that has not reached the server. Kept on the phone, so a reload does not lose it.
  const [unsent, setUnsent] = useState<Pending | null>(() => restore(loadJson<unknown>("unsent", null), Date.now()));
  useEffect(() => saveJson("unsent", unsent), [unsent]);
  const [state, setState] = useState<MyAlert>({ alert: null, answeredBy: null });
  const [signal, setSignal] = useState<PatientSignal | null>(null);
  const [signalFailed, setSignalFailed] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [sending, setSending] = useState(false);
  // The need said aloud, shown on the board as already chosen.
  const [spokenNeed, setSpokenNeed] = useState<{ need: NeedId; detail?: NeedDetailId } | undefined>();
  // The question asked after a spoken call, e.g. "Đau ở đâu?".
  const [follow, setFollow] = useState<{ need?: NeedId; after: Promise<unknown> } | null>(null);
  // When the server last answered: old news is not read out as if it were current.
  const [heardAt, setHeardAt] = useState(() => Date.now());
  const [canceling, setCanceling] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [showBot, setShowBot] = useState(false);
  const [botQuestion, setBotQuestion] = useState<{ text: string; unsure: boolean } | undefined>();
  const speaker = useSpeaker("speakForMe");
  // Listening stays on while SmartBot is open: hearing something brings this screen back.
  const [signalHeard, setSignalHeard] = useState<Signal | null>(null);
  const hear = (s: Signal) => {
    setShowBot(false);
    setBotQuestion(undefined);
    setFollow(null);
    setSignalHeard(s);
  };
  const ears = useEars(t, "patient", { wake: (more) => hear({ kind: "wake", more }), cry: () => hear({ kind: "cry" }) });
  const [hasVoice, setHasVoice] = useState(() => canSpeak(t.speechLang));
  // The last call shown, so its final step stays readable for a moment after it closes.
  const [shownId, setShownId] = useState<string | null>(null);

  const a = state.alert && state.alert.status !== "resolved" && state.alert.status !== "cancelled" ? state.alert : null;
  const patientId = patient?.id;
  const calling = !!a;
  const openId = a?.id;
  useEffect(() => {
    if (openId) setShownId(openId);
    else {
      setSpokenNeed(undefined);
      setFollow(null);
    }
  }, [openId]);

  // Poll the patient's own record and open alert. The id is never sent from the
  // phone; the server resolves it from this account.
  useEffect(() => {
    let live = true;
    async function tick() {
      try {
        const m = await me(token);
        if (live && "patient" in m && m.patient) {
          setPatient(m.patient);
          keepPatient(m.patient);
        }
        const al = await myAlert(token);
        if (live) {
          setState(al);
          setHeardAt(Date.now());
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onExpired?.();
      }
    }
    void tick();
    const poll = setInterval(tick, 3000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      live = false;
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [token, onExpired]);

  // The deep-teal card shows the live signal: flat when calm, spikes while calling.
  useEffect(() => {
    if (!patientId) return;
    let live = true;
    setSignal(null);
    setSignalFailed(false);
    getSignal(token, patientId, "live")
      .then((s) => live && setSignal(s))
      .catch(() => live && setSignalFailed(true));
    return () => {
      live = false;
    };
  }, [token, patientId, calling]);

  useEffect(() => {
    const check = () => setHasVoice(canSpeak(t.speechLang));
    check();
    return onVoices(check);
  }, [t.speechLang]);

  const tell = (text: string): Promise<void> => (speaker.on ? say(text, t.speechLang) : Promise.resolve());
  const needText = (need: NeedId, detail?: NeedDetailId) => t.sayNeed.replace("{need}", needLine({ need, needDetail: detail }, t));

  // Tell the patient, aloud, when someone has answered this call.
  const answered = a ? `${a.id}:${state.answeredBy ? state.answeredBy.role : ""}` : "";
  const before = useRef("");
  useEffect(() => {
    if (a && state.answeredBy && before.current === `${a.id}:`) tell(state.answeredBy.role === "family_caregiver" ? t.comingByCaregiver.replace("{name}", state.answeredBy.name ?? "") : t.hospitalGot);
    before.current = answered;
  }, [answered]);

  // While waiting, say now and then what is happening, so silence is never the only answer.
  const cut = now - heardAt > 12_000; // no answer from the server for a while
  const lost = !!a && now - heardAt > 20_000;
  const news = !a ? null : lost ? { key: `${a.id}:lost:${Math.floor((now - heardAt) / 120_000)}`, text: t.st_lost } : waitingNews(state, now, t);
  const told = useRef("");
  useEffect(() => {
    if (unsent || !news || news.key === told.current || follow || micInUse() || isSpeaking()) return;
    told.current = news.key;
    void tell(news.text);
  }, [now]);

  async function sendNeed(id: string, need: NeedId, detail?: NeedDetailId): Promise<Promise<void>[]> {
    await setNeed(token, id, need, detail);
    // In a list, so that waiting for the server does not also wait for the voice.
    return [tell(needText(need, detail))];
  }
  /** After a spoken call: one question more, unless there is danger or nothing left to ask. */
  function askMore(p: Plea, after: Promise<unknown>) {
    if (p.calm && (!p.need || (detailsOf(p.need).length > 0 && !p.detail))) setFollow({ need: p.need, after });
  }

  /** `plea`: the call was spoken. */
  async function call(plea?: Plea) {
    const need = plea?.need;
    if (!patientId) return;
    setSending(true);
    setNote(null);
    try {
      const alert = await callHelp(token, patientId);
      await buzz();
      setState({ alert, answeredBy: null });
      if (need) {
        // The call is already out: a failed need must not look like a failed call.
        const said = await sendNeed(patientId, need, plea.detail).catch(() => setNote({ tone: "danger", text: t.needFailed }));
        setSpokenNeed({ need, detail: plea.detail });
        if (said) askMore(plea, said[0]!);
      } else {
        const said = tell(t.sayHelp);
        if (plea) askMore(plea, said);
      }
    } catch (e) {
      if (willRetry(e)) setUnsent((u) => merge(u, Date.now(), need, plea?.detail));
      else setNote({ tone: "danger", text: t.helpFailed });
    } finally {
      setSending(false);
    }
  }

  // Keep sending a call that did not get through, and at once when the network returns.
  const retrying = useRef(false);
  const retry = useRef(async () => {});
  retry.current = async () => {
    if (!unsent || !patientId || retrying.current) return;
    retrying.current = true;
    try {
      const alert = await callHelp(token, patientId);
      setUnsent(null);
      setHeardAt(Date.now());
      setState({ alert, answeredBy: null });
      setNote({ tone: "ok", text: t.off_sent });
      void tell(t.off_sent);
      if (unsent.need) {
        const { need, detail } = unsent;
        await setNeed(token, patientId, need, detail).then(() => setSpokenNeed({ need, detail }), () => setNote({ tone: "danger", text: t.needFailed }));
      }
    } catch (e) {
      if (!willRetry(e)) {
        setUnsent(null);
        setNote({ tone: "danger", text: t.helpFailed });
      }
    } finally {
      retrying.current = false;
    }
  };
  const waiting = !!unsent && !!patientId;
  useEffect(() => {
    if (!waiting) return;
    const go = () => void retry.current();
    const id = setInterval(go, 3000);
    const online = typeof window !== "undefined" && !!window.addEventListener;
    if (online) window.addEventListener("online", go);
    return () => {
      clearInterval(id);
      if (online) window.removeEventListener("online", go);
    };
  }, [waiting]);

  async function cancel() {
    if (!patientId) return;
    setCanceling(true);
    setNote(null);
    try {
      const res = (await cancelGesture(token, patientId)) as Partial<Alert> | null;
      setNote(res?.status === "cancelled" ? { tone: "ok", text: t.cancelled } : { tone: "danger", text: t.cancelTooLate });
      setState(await myAlert(token));
    } catch {
      setNote({ tone: "danger", text: t.cancelFailed });
    } finally {
      setCanceling(false);
    }
  }

  /** A need said while a call is already open. */
  function spoken(p: Plea) {
    if (!patientId || !p.need) return;
    const need = p.need;
    if (unsent) return setUnsent((u) => merge(u, Date.now(), need, p.detail));
    setFollow(null);
    sendNeed(patientId, need, p.detail).then(
      (said) => {
        setSpokenNeed({ need, detail: p.detail });
        askMore(p, said[0]!);
      },
      () => setNote({ tone: "danger", text: t.needFailed }),
    );
  }

  if (showBot)
    return (
      <View style={{ flex: 1 }}>
        <SmartBot token={token} role="patient" t={t} first={botQuestion} onCall={(p) => { setShowBot(false); setBotQuestion(undefined); void call(p); }} onNeed={(p) => { setShowBot(false); setBotQuestion(undefined); spoken(p); }} onClose={() => { setShowBot(false); setBotQuestion(undefined); }} />
        <EarsPill t={t} ears={ears} />
        {ears.setup}
      </View>
    );
  if (!patient) {
    return (
      <View style={styles.center}>
        <Text style={shared.muted}>{t.loading}</Text>
      </View>
    );
  }

  const sensor = sensorState(patient.sensorHealth, t);
  const loc = patient.location;
  const where = loc.room ? `Phòng ${loc.room}${loc.ward ? ` · ${loc.ward}` : ""}` : loc.address ?? "";
  const provisional = a && (a.status === "created" || a.status === "delivered") && !a.acknowledgedAt && a.provisionalUntil > now;
  const remaining = a ? Math.max(0, Math.ceil((a.provisionalUntil - now) / 1000)) : 0;

  // What the status card says once a call is open.
  let title = t.sent;
  let sub = "";
  if (a) {
    if (a.realertAt != null) {
      title = t.againTitle;
      sub = t.againSub;
    } else if (state.arrivedBy) {
      title = state.arrivedBy.role === "family_caregiver" ? t.st_arrived.replace("{name}", state.arrivedBy.name ?? "") : t.st_arrivedHospital;
      sub = t.st_arrivedNot;
    } else if (a.status === "dispatched") title = t.ambulanceLogged;
    else if (state.answeredBy) {
      if (state.answeredBy.role === "family_caregiver") {
        title = t.comingByCaregiver.replace("{name}", state.answeredBy.name ?? "");
        sub = hm(state.answeredBy.at);
      } else {
        title = t.hospitalGot;
        sub = hm(state.answeredBy.at);
      }
    }
  }

  const patternName = (t[`pattern_${patient.helpPatternId}` as keyof Strings] as string) || "";
  const patternHow = (t[`how_${patient.helpPatternId}` as keyof Strings] as string) || "";

  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={[shared.page, { paddingTop: 10 }]}>
      {/* 1. Who, where, and the sensor state. */}
      <View style={styles.headRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} accessibilityRole="header">{patient.displayName}</Text>
          {!!where && <Text style={shared.muted}>{where}</Text>}
        </View>
        <Chip tone={sensor.tone} icon={sensor.icon}>{sensor.label}</Chip>
      </View>

      {sensor.lost && <Notice tone="danger" icon="offline" style={{ marginTop: 14 }}>{t.sensorLostHint}</Notice>}

      {cut && !unsent && <Notice tone="danger" icon="offline" style={{ marginTop: 14 }}>{a ? t.st_lost : t.off_before}</Notice>}

      {/* 2. Call for help, or the live status once a call is open. */}
      {unsent ? (
        <UnsentCall call={unsent} contact={patient.emergencyContacts[0]} now={now} t={t} onRetry={() => void retry.current()} onCancel={() => setUnsent(null)} />
      ) : !a ? (
        <View style={styles.stage}>
          <Text style={styles.listening}>{t.listening}</Text>
          <Pressable
            onPress={() => void call()}
            disabled={sending}
            style={({ pressed }) => [styles.callBtn, (pressed || sending) && { backgroundColor: colors.dangerh }]}
            accessibilityRole="button"
            accessibilityLabel={sending ? t.sending : t.callForHelp}
            accessibilityState={{ busy: sending, disabled: sending }}
          >
            <Icon name="bell" size={52} color={colors.onAccent} />
            <Text style={styles.callText} maxFontSizeMultiplier={1.3}>{sending ? t.sending : t.callForHelp}</Text>
          </Pressable>
        </View>
      ) : (
        <Enter style={[styles.sentBox, a?.realertAt != null && styles.sentAgain]}>
          <Text style={styles.sentTitle} accessibilityRole="header" accessibilityLiveRegion="assertive">{title}</Text>
          {!!sub && <Text style={styles.sentSub}>{sub}</Text>}
          {provisional && (
            <>
              <Text style={styles.countdown}>{t.cancelWindow} {remaining}s</Text>
              <Button label={canceling ? t.sending : t.cancel} busy={canceling} onPress={cancel} style={{ width: "100%", minHeight: 64, borderWidth: 2 }} />
            </>
          )}
          <Button variant="primary" label={sending ? t.sending : t.callAgain} busy={sending} onPress={() => void call()} style={{ width: "100%", minHeight: 64, marginTop: provisional ? 10 : 4 }} />
        </Enter>
      )}

      {/* Calling by voice: someone nearby speaks, or the patient cries out three times. */}
      <VoiceCall
        t={t}
        open={!!a || !!unsent}
        ears={ears}
        signal={signalHeard}
        onTaken={() => setSignalHeard(null)}
        onCall={(p) => void call(p)}
        onNeed={spoken}
        onQuestion={(text, unsure) => {
          setBotQuestion({ text, unsure });
          setShowBot(true);
        }}
      />

      {note && <Notice tone={note.tone} icon={note.tone === "danger" ? "alert" : "check"} style={{ marginTop: 16 }}>{note.text}</Notice>}

      {a && follow && (
        <FollowUp
          key={follow.need ?? "need"}
          t={t}
          need={follow.need}
          after={follow.after}
          send={async (need, detail) => {
            const said = await sendNeed(patient.id, need, detail);
            setSpokenNeed({ need, detail });
            if (detail === "chest") void said[0]!.then(() => tell(t.chestCare));
          }}
          // "Cứu tôi", then "đau": now ask where.
          onClose={(next) => setFollow(next && detailsOf(next).length > 0 ? { need: next, after: new Promise((r) => setTimeout(r, 2500)) } : null)}
        />
      )}

      {/* The call's steps, then what the patient needs (scanned with one bite). */}
      {shownId && <CallProgress key={`p-${shownId}`} t={t} load={() => latestAlert(token, patient.id)} onClosed={() => setShownId((x) => (x === shownId ? null : x))} />}
      {openId && <NeedBoard key={`${openId}-${spokenNeed?.need ?? ""}-${spokenNeed?.detail ?? ""}`} t={t} initial={spokenNeed} send={(need) => sendNeed(patient.id, need)} onClosed={() => void myAlert(token).then(setState).catch(() => {})} />}

      {/* 3. The live jaw signal on a deep-teal card, then the pattern + how-to. */}
      <View style={styles.signalCard}>
        <View style={styles.signalHead}>
          <Text style={styles.signalTitle}>{t.yourSignal}</Text>
          <Chip tone="info" icon="bell">{t.simLabel}</Chip>
        </View>
        {signal ? (
          <View accessible accessibilityRole="image" accessibilityLabel={t.signalCaption}>
            <SignalTrace signal={signal} thresholdLabel={t.threshold} dark />
          </View>
        ) : (
          <Text style={{ color: colors.onDeepMuted, fontSize: 17 }}>{signalFailed ? t.signalFailed : t.signalLoading}</Text>
        )}
      </View>
      <View style={styles.patternRow}>
        <PatternGlyph id={patient.helpPatternId} />
        <View style={{ flex: 1 }}>
          <Text style={shared.muted}>{t.yourPattern}</Text>
          <Text style={shared.h2}>{patternName}</Text>
          {!!patternHow && <Text style={styles.how}>{patternHow}</Text>}
        </View>
      </View>

      {/* The phone speaks for the patient. */}
      <Button icon="sound" label={t.speakForMe} hint={!hasVoice ? t.speakNoVoice : speaker.on ? t.speakOn : t.speakOff} disabled={!hasVoice} onPress={speaker.toggle} style={{ minHeight: 64, marginTop: 16 }} />

      {/* 4. Ask SmartBot. */}
      <Button icon="chat" label={t.askSmartBot} onPress={() => setShowBot(true)} style={{ minHeight: 64, marginTop: 16 }} />

      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
      <EarsPill t={t} ears={ears} />
      {ears.setup}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { color: colors.fg, fontSize: 24, lineHeight: 30, fontWeight: "700", fontFamily: fonts.bold },
  stage: { alignItems: "center", marginTop: 14 },
  listening: { color: colors.fg, fontSize: 20, lineHeight: 28 },
  callBtn: { width: 240, height: 240, borderRadius: 120, borderWidth: 10, borderColor: "#F3C6C6", backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", gap: 8, padding: 16, marginTop: 10 },
  callText: { color: colors.onAccent, fontSize: 32, lineHeight: 40, fontWeight: "800", textAlign: "center", fontFamily: fonts.bold },
  sentBox: { alignItems: "center", marginTop: 14, padding: 18, borderRadius: 14, borderWidth: 2, borderColor: colors.ok, backgroundColor: colors.oksoft },
  sentAgain: { borderColor: colors.warn, backgroundColor: colors.warnsoft },
  sentTitle: { color: colors.fg, fontSize: 26, lineHeight: 34, fontWeight: "800", textAlign: "center", fontFamily: fonts.bold },
  sentSub: { color: colors.mutedfg, fontSize: 18, lineHeight: 26, marginTop: 4, fontVariant: ["tabular-nums"] },
  countdown: { color: colors.fg, fontSize: 22, lineHeight: 30, fontWeight: "600", marginTop: 12, marginBottom: 10, fontVariant: ["tabular-nums"] },
  signalCard: { marginTop: 20, padding: 14, borderRadius: 16, backgroundColor: colors.accent },
  signalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  signalTitle: { color: colors.onAccent, fontSize: 18, lineHeight: 26, fontWeight: "700", fontFamily: fonts.bold },
  patternRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 14 },
  how: { color: colors.fg, fontSize: 18, lineHeight: 26, marginTop: 4 },
});
