import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Alert, NeedId } from "@peep/types";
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
import { NeedBoard } from "./NeedBoard";
import { CallProgress } from "./CallProgress";
import { SignalTrace } from "./SignalTrace";
import { SmartBot } from "./SmartBot";
import { EarsPill, useEars } from "./Ears";
import { VoiceCall, useSpeaker, type Signal } from "./VoiceCall";
import { canSpeak, onVoices, say } from "./voice";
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
  const [patient, setPatient] = useState<PatientWithHealth | null>(null);
  const [state, setState] = useState<MyAlert>({ alert: null, answeredBy: null });
  const [signal, setSignal] = useState<PatientSignal | null>(null);
  const [signalFailed, setSignalFailed] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [sending, setSending] = useState(false);
  // The need said aloud, shown on the board as already chosen.
  const [spokenNeed, setSpokenNeed] = useState<NeedId | undefined>();
  const [canceling, setCanceling] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [showBot, setShowBot] = useState(false);
  const [botQuestion, setBotQuestion] = useState<string | undefined>();
  const speaker = useSpeaker("speakForMe");
  // Listening stays on while SmartBot is open: hearing something brings this screen back.
  const [signalHeard, setSignalHeard] = useState<Signal | null>(null);
  const hear = (s: Signal) => {
    setShowBot(false);
    setBotQuestion(undefined);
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
    else setSpokenNeed(undefined);
  }, [openId]);

  // Poll the patient's own record and open alert. The id is never sent from the
  // phone; the server resolves it from this account.
  useEffect(() => {
    let live = true;
    async function tick() {
      try {
        const m = await me(token);
        if (live && "patient" in m && m.patient) setPatient(m.patient);
        const al = await myAlert(token);
        if (live) setState(al);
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

  const tell = (text: string) => speaker.on && say(text, t.speechLang);
  const needText = (need: NeedId) => t.sayNeed.replace("{need}", t[`need_${need}` as keyof Strings]);

  // Tell the patient, aloud, when someone has answered this call.
  const answered = a ? `${a.id}:${state.answeredBy ? state.answeredBy.role : ""}` : "";
  const before = useRef("");
  useEffect(() => {
    if (a && state.answeredBy && before.current === `${a.id}:`) tell(state.answeredBy.role === "family_caregiver" ? t.comingByCaregiver.replace("{name}", state.answeredBy.name ?? "") : t.hospitalGot);
    before.current = answered;
  }, [answered]);

  async function sendNeed(id: string, need: NeedId) {
    const res = await setNeed(token, id, need);
    tell(needText(need));
    return res;
  }

  async function call(need?: NeedId) {
    if (!patientId) return;
    setSending(true);
    setNote(null);
    try {
      const alert = await callHelp(token, patientId);
      await buzz();
      setState({ alert, answeredBy: null });
      if (need) {
        // The call is already out: a failed need must not look like a failed call.
        await sendNeed(patientId, need).catch(() => setNote({ tone: "danger", text: t.needFailed }));
        setSpokenNeed(need);
      } else tell(t.sayHelp);
    } catch {
      setNote({ tone: "danger", text: t.helpFailed });
    } finally {
      setSending(false);
    }
  }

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

  if (showBot)
    return (
      <View style={{ flex: 1 }}>
        <SmartBot token={token} role="patient" t={t} first={botQuestion} onCall={(need) => { setShowBot(false); setBotQuestion(undefined); void call(need); }} onClose={() => { setShowBot(false); setBotQuestion(undefined); }} />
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
    if (a.status === "dispatched") title = t.ambulanceLogged;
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

      {/* 2. Call for help, or the live status once a call is open. */}
      {!a ? (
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
        <Enter style={styles.sentBox}>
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
        open={!!a}
        ears={ears}
        signal={signalHeard}
        onTaken={() => setSignalHeard(null)}
        onCall={(need) => void call(need)}
        onNeed={(need) => {
          sendNeed(patient.id, need).then(
            () => setSpokenNeed(need),
            () => setNote({ tone: "danger", text: t.needFailed }),
          );
        }}
        onQuestion={(q) => {
          setBotQuestion(q);
          setShowBot(true);
        }}
      />

      {note && <Notice tone={note.tone} icon={note.tone === "danger" ? "alert" : "check"} style={{ marginTop: 16 }}>{note.text}</Notice>}

      {/* The call's steps, then what the patient needs (scanned with one bite). */}
      {shownId && <CallProgress key={`p-${shownId}`} t={t} load={() => latestAlert(token, patient.id)} onClosed={() => setShownId((x) => (x === shownId ? null : x))} />}
      {openId && <NeedBoard key={`${openId}-${spokenNeed ?? ""}`} t={t} initial={spokenNeed} send={(need) => sendNeed(patient.id, need)} onClosed={() => void myAlert(token).then(setState).catch(() => {})} />}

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
  sentTitle: { color: colors.fg, fontSize: 26, lineHeight: 34, fontWeight: "800", textAlign: "center", fontFamily: fonts.bold },
  sentSub: { color: colors.mutedfg, fontSize: 18, lineHeight: 26, marginTop: 4, fontVariant: ["tabular-nums"] },
  countdown: { color: colors.fg, fontSize: 22, lineHeight: 30, fontWeight: "600", marginTop: 12, marginBottom: 10, fontVariant: ["tabular-nums"] },
  signalCard: { marginTop: 20, padding: 14, borderRadius: 16, backgroundColor: colors.accent },
  signalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  signalTitle: { color: colors.onAccent, fontSize: 18, lineHeight: 26, fontWeight: "700", fontFamily: fonts.bold },
  patternRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 14 },
  how: { color: colors.fg, fontSize: 18, lineHeight: 26, marginTop: 4 },
});
