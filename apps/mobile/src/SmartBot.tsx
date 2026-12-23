import { useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Alert } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { ackAlert, askPeep, callHelp, caregiverAlerts, me, myAlert, type MyAlert, type PatientWithHealth } from "./api";
import { Button, Icon, Notice } from "./ui";
import { Countdown, pause, pleaOf, useMic, type Asking, type Plea } from "./VoiceCall";
import { canListen, ding, isSpeaking, say, stopSaying } from "./voice";
import { COUNTDOWN_UNSURE, interpret, topicOf, yesNo } from "./voiceIntent";
import { clockText, statusText, summaryText } from "./voiceAnswers";

// Matches the dashboard's SmartBot box: same logo, same bubbles. The large
// buttons are answered on the phone from app data. Typed questions go to the
// backend's /chat: only the text is sent, and health questions are refused
// there before any model sees them.
const logo = require("../assets/smartbot-logo.png");

type QKey = "who_coming" | "how_call" | "sensor_ok" | "cancel_how" | "who_needs" | "today" | "when_hospital" | "pattern_of" | "sensor_lost";
const PATIENT_Q: QKey[] = ["who_coming", "how_call", "sensor_ok", "cancel_how"];
const CAREGIVER_Q: QKey[] = ["who_needs", "today", "when_hospital", "pattern_of", "sensor_lost"];

const patternText = (id: string, t: Strings) => (t[`pattern_${id}` as keyof Strings] as string) || "";
const howText = (id: string, t: Strings) => (t[`how_${id}` as keyof Strings] as string) || "";

interface Ctx {
  t: Strings;
  patient: PatientWithHealth | null;
  patients: PatientWithHealth[];
  alert: MyAlert | null;
  alerts: Alert[];
  /** False until the first answer from the server, or when the last try failed. */
  fresh: boolean;
}

/** A conversation left open, e.g. by a TV answering, ends by itself. */
const MAX_TURNS = 12;

// Answers built from real app data, on the phone.
// It never gives medical advice, and never says help is coming unless someone
// has actually answered. No patient data leaves the phone.
function answer(key: QKey, { t, patient, patients, alert, alerts, fresh }: Ctx): string {
  // "Nobody needs help" must never be a guess.
  if (!fresh && (key === "who_coming" || key === "who_needs" || key === "today")) return t.a_not_fresh;
  switch (key) {
    case "who_coming":
      return statusText(alert ?? { alert: null, answeredBy: null }, Date.now(), t);
    case "today":
      return summaryText("", alerts, patients, Date.now(), t);
    case "how_call":
      return patient ? t.a_how_call.replace("{pattern}", patternText(patient.helpPatternId, t)).replace("{how}", howText(patient.helpPatternId, t)) : "";
    case "sensor_ok": {
      const h = patient?.sensorHealth;
      if (h && h.connected === false) return t.a_sensor_lost_now;
      if (h && h.batteryPct != null) return t.a_sensor_working.replace("{battery}", String(h.batteryPct));
      return t.a_sensor_sim;
    }
    case "cancel_how":
      return t.a_cancel_how;
    case "who_needs": {
      const open = alerts.filter((a) => a.status !== "resolved" && a.status !== "cancelled");
      if (open.length === 0) return t.a_who_needs_none;
      const names = open.map((a) => patients.find((p) => p.id === a.patientId)?.displayName ?? a.patientId).join(", ");
      return t.a_who_needs.replace("{names}", names);
    }
    case "when_hospital":
      return `${t.a_when_timer} ${t.a_when_immediate}`;
    case "pattern_of":
      return patients.length ? patients.map((p) => `${p.displayName}: ${patternText(p.helpPatternId, t)}`).join("\n") : "";
    case "sensor_lost":
      return t.a_sensor_lost_do;
  }
}

export function SmartBot({ token, role, t, first, listenNow, onListening, onCall, onNeed, onClose }: { token: string; role: "patient" | "caregiver"; t: Strings; /** A question already spoken on the patient screen. */ first?: { text: string; unsure: boolean }; /** Called by "PEEP ơi": open the microphone at once. */ listenNow?: boolean; onListening?: () => void; onCall?: (p: Plea) => void; /** A need said while a call is open. */ onNeed?: (p: Plea) => void; onClose?: () => void }) {
  const [patient, setPatient] = useState<PatientWithHealth | null>(null);
  const [patients, setPatients] = useState<PatientWithHealth[]>([]);
  const [alert, setAlert] = useState<MyAlert | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [thread, setThread] = useState<{ role: "user" | "bot"; text: string; src?: string; guard?: boolean }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [sent, setSent] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  // A conversation: the phone answers, then listens again, until "thôi" or silence.
  const [talking, setTalking] = useState(false);
  const talk = useRef(false);
  // Something was not understood and may have been a plea: waiting for yes or no.
  const [doubt, setDoubt] = useState(false);
  // What a spoken command needs a tap for.
  const [confirm, setConfirm] = useState<"coming" | "dial115" | null>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    let live = true;
    const tick = () => live && void load();
    tick();
    const id = setInterval(tick, 5000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [token, role]);
  useEffect(
    () => () => {
      if (talk.current) stopSaying();
      talk.current = false;
    },
    [],
  );

  // The latest from the server. A spoken question is answered from this, never from an older poll.
  const latest = useRef({ patient, patients, alert, alerts, fresh });
  async function load() {
    const next = { ...latest.current, fresh: true };
    try {
      const m = await me(token);
      if ("patient" in m) next.patient = m.patient;
      if ("patients" in m) next.patients = m.patients;
      if (role === "patient") next.alert = await myAlert(token);
      else next.alerts = await caregiverAlerts(token);
    } catch {
      next.fresh = false;
    }
    latest.current = next;
    setPatient(next.patient);
    setPatients(next.patients);
    setAlert(next.alert);
    setAlerts(next.alerts);
    setFresh(next.fresh);
    return next;
  }

  function ask(key: QKey) {
    const q = t[`q_${key}` as keyof Strings] as string;
    const a = answer(key, { t, patient, patients, alert, alerts, fresh });
    setThread((prev) => [...prev, { role: "user", text: q }, { role: "bot", text: a }]);
  }

  const mic = useMic(t, () => {});
  const isOpen = (x: MyAlert | null) => !!x?.alert && x.alert.status !== "resolved" && x.alert.status !== "cancelled";
  const add = (...m: { role: "user" | "bot"; text: string; src?: string; guard?: boolean }[]) => setThread((prev) => [...prev, ...m]);
  const tell = (text: string) => say(text, t.speechLang);

  /** Listen, answer, listen again. `opening` was already said on the patient's main screen. */
  async function converse(opening?: { text: string; unsure: boolean }) {
    if (talk.current) return;
    talk.current = true;
    setTalking(true);
    let unsure = false;
    try {
      let next = opening;
      for (let i = 0; i < MAX_TURNS && talk.current; i++) {
        let heard: string[];
        if (next) heard = [next.text];
        else {
          if (i > 0) {
            // A new alert may be being read out: its name comes first.
            for (let k = 0; k < 50 && isSpeaking() && talk.current; k++) await pause(200);
            ding();
            await pause(400);
            if (!talk.current) return;
          }
          const r = await mic.listen();
          if (!talk.current) return;
          // Asked "do you need someone?" and nothing usable came back: do not let it drop.
          if (typeof r === "string" || r.length === 0) {
            if (unsure && typeof r === "string") setAsking({ seconds: COUNTDOWN_UNSURE, heard: t.wakeHeardOnly });
            return;
          }
          heard = r;
        }
        const was = unsure;
        const res = await respond(heard, was, !!next?.unsure, !!next);
        next = undefined;
        unsure = res === "unsure";
        if (res === "end") return;
      }
    } finally {
      talk.current = false;
      setTalking(false);
      setDoubt(false);
    }
  }

  /** One spoken sentence. "unsure": we asked whether to call someone. */
  async function respond(alternatives: string[], asked: boolean, unsure: boolean, decided: boolean): Promise<"more" | "unsure" | "end"> {
    const heard = alternatives[0]!;
    const open = isOpen(latest.current.alert);
    // The patient's main screen has already worked out that this one is a question.
    const h = decided ? ({ kind: "question", text: heard } as const) : interpret(alternatives, { role, open });
    if (h.kind === "need" && onNeed) return onNeed({ need: h.need, detail: h.detail, calm: true }), "end";
    if (h.kind === "call" && onCall) return setAsking({ seconds: h.seconds, need: h.need, detail: h.detail, heard }), "end";
    if (asked) {
      setDoubt(false);
      const a = yesNo(alternatives);
      add({ role: "user", text: heard });
      if (a === "yes" && onCall) return onCall({ calm: true }), "end";
      if (a === "no") {
        add({ role: "bot", text: t.talkOk });
        await tell(t.talkOk);
        return "more";
      }
      // A clear question about the call or the time also shows that this is not an emergency.
      if (!topicOf(heard, role)) return setAsking({ seconds: COUNTDOWN_UNSURE, heard }), "end";
    }
    if (h.kind === "coming") {
      const waiting = waitingOf((await load()).alerts);
      const text = waiting.length === 0 ? t.comingNone : waiting.length === 1 ? t.comingAsk.replace("{name}", nameOf(waiting[0]!)) : t.comingWhich;
      add({ role: "user", text: heard }, { role: "bot", text });
      setConfirm(waiting.length > 0 ? "coming" : null);
      void tell(text);
      return "end";
    }
    if (h.kind === "dial115") {
      add({ role: "user", text: heard }, { role: "bot", text: t.dial115Ask });
      setConfirm("dial115");
      void tell(t.dial115Ask);
      return "end";
    }
    if (topicOf(heard, role) === "bye") {
      add({ role: "user", text: heard }, { role: "bot", text: t.talkBye });
      void tell(t.talkBye);
      return "end";
    }
    return askText(heard, true, unsure);
  }

  const nameOf = (a: Alert) => latest.current.patients.find((p) => p.id === a.patientId)?.displayName ?? a.patientId;
  const waitingOf = (l: Alert[]) => l.filter((a) => a.status === "created" || a.status === "delivered");
  const waiting = waitingOf(alerts);

  async function take(a: Alert) {
    setConfirm(null);
    let text = t.comingDone;
    try {
      await ackAlert(token, a.id);
      setAlerts(await caregiverAlerts(token));
    } catch {
      text = t.comingFail;
    }
    setThread((prev) => [...prev, { role: "bot", text: text.replace("{name}", nameOf(a)) }]);
    say(text.replace("{name}", nameOf(a)), t.speechLang);
  }

  useEffect(() => {
    if (!listenNow) return;
    onListening?.();
    void converse();
  }, [listenNow]);

  const asked = useRef(false);
  useEffect(() => {
    if (!first || asked.current) return;
    asked.current = true;
    void converse(first);
  }, [first]);

  function askTyped() {
    if (!text.trim() || busy || talk.current) return;
    setText("");
    return askText(text.trim(), false, false);
  }
  function stopTalk() {
    talk.current = false;
    mic.stop();
    stopSaying();
    setTalking(false);
  }

  /** Spoken questions are answered aloud as well. */
  async function askText(q: string, aloud: boolean, unsure: boolean): Promise<"more" | "unsure" | "end"> {
    setConfirm(null);
    // Who is calling or coming is live app data: answer it here, not in the cloud.
    const live = /\bai\b.*(cần giúp|đang gọi|gọi cứu|đang đến|sẽ đến)/i.test(q.normalize("NFC"));
    const topic = topicOf(q, role);
    add({ role: "user", text: q });
    if (topic === "clock") {
      const a = clockText(Date.now(), t);
      add({ role: "bot", text: a });
      if (aloud) await tell(a);
      return "more";
    }
    if (live || topic === "status" || topic === "summary") {
      setBusy(true);
      const now = await load();
      setBusy(false);
      const a = topic === "summary" && now.fresh ? summaryText(q, now.alerts, now.patients, Date.now(), t) : answer(role === "patient" ? "who_coming" : "who_needs", { t, ...now });
      add({ role: "bot", text: a, src: topic === "summary" && now.fresh ? t.su_src : t.botFromApp });
      if (aloud) await tell(a);
      return "more";
    }
    setBusy(true);
    let spokenAnswer = t.askFailed;
    try {
      const r = await askPeep(token, q);
      if (r.urgent) setConfirm("dial115");
      // On the patient's phone an unclear sentence may be a plea: ask before moving on.
      if (aloud && r.unknown && onCall && !isOpen(latest.current.alert)) return await askDoubt();
      spokenAnswer = r.answer;
      setThread((prev) => [...prev, { role: "bot", text: r.answer, guard: r.source === "guard", src: r.source === "guard" ? t.askOutOfScope : r.source === "model" ? t.askFromModel : r.source === "talk" ? undefined : t.askFromGuide }]);
    } catch {
      if (unsure) return await askDoubt();
      setThread((prev) => [...prev, { role: "bot", text: t.askFailed, guard: true }]);
    } finally {
      setBusy(false);
    }
    if (aloud) await tell(spokenAnswer);
    return "more";
  }
  async function askDoubt(): Promise<"unsure"> {
    setBusy(false);
    add({ role: "bot", text: t.talkUnsure });
    setDoubt(true);
    await tell(t.talkUnsure);
    return "unsure";
  }

  async function help() {
    if (!patient) return;
    try {
      await callHelp(token, patient.id);
      setSent(true);
    } catch {
      /* ignore */
    }
  }

  const questions = role === "patient" ? PATIENT_Q : CAREGIVER_Q;

  return (
    <View style={{ flex: 1 }}>
    <ScrollView ref={scroll} onContentSizeChange={() => thread.length > 0 && scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={[shared.page, { paddingTop: 10 }]} keyboardShouldPersistTaps="handled">
      {onClose && <Button label={t.back} icon="back" onPress={onClose} style={{ alignSelf: "flex-start", marginBottom: 10 }} />}
      <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel="VNPT SmartBot" />
      <Text style={[shared.muted, { marginTop: 4 }]}>{t.botCanned}</Text>

      {role === "patient" &&
        (sent ? (
          <Notice tone="ok" icon="check" style={{ marginTop: 14 }}>{t.sent}</Notice>
        ) : (
          <Pressable onPress={help} style={({ pressed }) => [styles.call, pressed && { backgroundColor: colors.dangerh }]} accessibilityRole="button" accessibilityLabel={t.callForHelp}>
            <Icon name="bell" size={26} color={colors.onAccent} />
            <Text style={styles.callText}>{t.callForHelp}</Text>
          </Pressable>
        ))}

      <View style={{ marginTop: 14, gap: 8 }}>
        {thread.map((m, i) => (
          <View key={i} style={[styles.bubble, m.role === "user" ? styles.user : styles.bot, m.guard && styles.guard]}>
            <Text style={[styles.bubbleText, m.role === "user" && { color: colors.onAccent }]}>{m.text}</Text>
            {!!m.src && <Text style={styles.src}>{m.src}</Text>}
          </View>
        ))}
        {doubt && (
          <>
            <Button variant="primary" icon="bell" label={t.talkCall} onPress={() => { stopTalk(); onCall?.({ calm: true }); }} style={{ minHeight: 64 }} />
            <Text style={shared.muted}>{t.talkUnsureHint}</Text>
          </>
        )}
        {confirm === "coming" &&
          waiting.map((a) => <Button key={a.id} variant="primary" icon="check" label={waiting.length === 1 ? t.comingYes : nameOf(a)} onPress={() => void take(a)} style={{ minHeight: 60 }} />)}
        {confirm === "dial115" && (
          <Pressable onPress={() => void Linking.openURL("tel:115")} style={[styles.call, { marginTop: 4 }]} accessibilityRole="button">
            <Icon name="phone" size={26} color={colors.onAccent} />
            <Text style={styles.callText}>{t.call115}</Text>
          </Pressable>
        )}
        {busy && <Text style={shared.muted} accessibilityLiveRegion="polite">{t.askThinking}</Text>}
      </View>

      <View style={{ marginTop: 16, gap: 10 }}>
        {questions.map((k) => (
          <Button key={k} label={t[`q_${k}` as keyof Strings] as string} onPress={() => ask(k)} style={{ minHeight: 56 }} />
        ))}
      </View>
      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
      {asking && <Countdown t={t} {...asking} onCall={() => { setAsking(null); onCall?.(pleaOf(asking)); }} onStop={() => setAsking(null)} />}
      <View style={styles.bar}>
        {(mic.on || mic.problem || talking) && <Text style={[shared.muted, styles.micNote]} accessibilityLiveRegion="polite">{mic.on ? mic.partial || `${t.voiceListening} ${talking && thread.length > 0 ? t.talkOn : t.micPrivacy}` : talking ? t.talkOn : mic.problem}</Text>}
        <View style={styles.barRow}>
          <TextInput
            value={text}
            onChangeText={setText}
            maxLength={500}
            placeholder={t.askPlaceholder}
            placeholderTextColor={colors.mutedfg}
            accessibilityLabel={t.askSmartBot}
            onSubmitEditing={() => void askTyped()}
            returnKeyType="send"
            style={styles.input}
          />
          {canListen && (
            <Pressable onPress={() => (talking ? stopTalk() : void converse())} disabled={busy && !talking} accessibilityRole="button" accessibilityLabel={talking ? t.voiceTapStop : t.micAsk} style={[styles.mic, talking && styles.micOn]}>
              <Icon name="mic" size={26} color={talking ? colors.onAccent : colors.fg} />
            </Pressable>
          )}
          <Button variant="primary" label={t.askSend} busy={busy} onPress={() => void askTyped()} style={{ minWidth: 84, minHeight: 56 }} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { width: 150, height: 36 },
  call: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 64, borderRadius: 14, backgroundColor: colors.danger, marginTop: 14 },
  callText: { color: colors.onAccent, fontSize: 22, fontWeight: "800", fontFamily: fonts.bold },
  bubble: { maxWidth: "88%", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  user: { alignSelf: "flex-end", backgroundColor: colors.accent },
  bot: { alignSelf: "flex-start", backgroundColor: colors.raised },
  guard: { backgroundColor: colors.warnsoft, borderWidth: 1, borderColor: colors.warn },
  src: { color: colors.mutedfg, fontSize: 14, lineHeight: 20, marginTop: 4, fontFamily: fonts.text },
  bar: { borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 10 },
  barRow: { flexDirection: "row", gap: 8, alignItems: "stretch", width: "100%", maxWidth: 560, alignSelf: "center" },
  input: { flex: 1, minWidth: 0, minHeight: 56, borderWidth: 1, borderColor: colors.control, borderRadius: 10, paddingHorizontal: 12, fontSize: 18, color: colors.fg, backgroundColor: colors.card, fontFamily: fonts.text },
  mic: { width: 56, minHeight: 56, borderRadius: 10, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  micOn: { backgroundColor: colors.danger, borderColor: colors.danger },
  micNote: { width: "100%", maxWidth: 560, alignSelf: "center", marginBottom: 8 },
  bubbleText: { color: colors.fg, fontSize: 17, lineHeight: 25, fontFamily: fonts.text },
});
