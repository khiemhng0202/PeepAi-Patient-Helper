import { useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Alert, NeedId } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { ackAlert, askPeep, callHelp, caregiverAlerts, me, myAlert, type MyAlert, type PatientWithHealth } from "./api";
import { Button, Icon, Notice } from "./ui";
import { Countdown, useMic } from "./VoiceCall";
import { canListen, say } from "./voice";
import { interpret } from "./voiceIntent";

// Matches the dashboard's SmartBot box: same logo, same bubbles. The large
// buttons are answered on the phone from app data. Typed questions go to the
// backend's /chat: only the text is sent, and health questions are refused
// there before any model sees them.
const logo = require("../assets/smartbot-logo.png");
const hm = (ms: number) => new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

type QKey = "who_coming" | "how_call" | "sensor_ok" | "cancel_how" | "who_needs" | "when_hospital" | "pattern_of" | "sensor_lost";
const PATIENT_Q: QKey[] = ["who_coming", "how_call", "sensor_ok", "cancel_how"];
const CAREGIVER_Q: QKey[] = ["who_needs", "when_hospital", "pattern_of", "sensor_lost"];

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

// Answers built from real app data, on the phone.
// It never gives medical advice, and never says help is coming unless someone
// has actually answered. No patient data leaves the phone.
function answer(key: QKey, { t, patient, patients, alert, alerts, fresh }: Ctx): string {
  // "Nobody needs help" must never be a guess.
  if (!fresh && (key === "who_coming" || key === "who_needs")) return t.a_not_fresh;
  switch (key) {
    case "who_coming": {
      const a = alert?.alert && alert.alert.status !== "resolved" && alert.alert.status !== "cancelled" ? alert.alert : null;
      if (!a) return t.a_coming_none;
      if (alert?.answeredBy) {
        if (alert.answeredBy.role === "family_caregiver")
          return t.a_coming_caregiver.replace("{name}", alert.answeredBy.name ?? "").replace("{time}", hm(alert.answeredBy.at));
        return t.a_coming_hospital.replace("{time}", hm(alert.answeredBy.at));
      }
      return t.a_coming_waiting;
    }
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

export function SmartBot({ token, role, t, first, listenNow, onListening, onCall, onClose }: { token: string; role: "patient" | "caregiver"; t: Strings; /** A question already spoken on the patient screen. */ first?: string; /** Called by "PEEP ơi": open the microphone at once. */ listenNow?: boolean; onListening?: () => void; onCall?: (need?: NeedId) => void; onClose?: () => void }) {
  const [patient, setPatient] = useState<PatientWithHealth | null>(null);
  const [patients, setPatients] = useState<PatientWithHealth[]>([]);
  const [alert, setAlert] = useState<MyAlert | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [thread, setThread] = useState<{ role: "user" | "bot"; text: string; src?: string; guard?: boolean }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [sent, setSent] = useState(false);
  const [asking, setAsking] = useState<{ seconds: number; need?: NeedId; heard: string } | null>(null);
  // What a spoken command needs a tap for.
  const [confirm, setConfirm] = useState<"coming" | "dial115" | null>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    let live = true;
    async function tick() {
      try {
        const m = await me(token);
        if (!live) return;
        if ("patient" in m) setPatient(m.patient);
        if ("patients" in m) setPatients(m.patients);
        if (role === "patient") setAlert(await myAlert(token));
        else setAlerts(await caregiverAlerts(token));
        if (live) setFresh(true);
      } catch {
        if (live) setFresh(false);
      }
    }
    void tick();
    const id = setInterval(tick, 5000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [token, role]);

  function ask(key: QKey) {
    const q = t[`q_${key}` as keyof Strings] as string;
    const a = answer(key, { t, patient, patients, alert, alerts, fresh });
    setThread((prev) => [...prev, { role: "user", text: q }, { role: "bot", text: a }]);
  }

  const mic = useMic(t, (alternatives) => {
    const h = interpret(alternatives, { role, open: !!alert?.alert && alert.alert.status !== "resolved" && alert.alert.status !== "cancelled" });
    const heard = alternatives[0]!;
    if (h.kind === "need" && onCall) onCall(h.need);
    else if (h.kind === "call" && onCall) setAsking({ seconds: h.seconds, need: h.need, heard });
    else if (h.kind === "coming") {
      setThread((prev) => [...prev, { role: "user", text: heard }, { role: "bot", text: waiting.length === 0 ? t.comingNone : waiting.length === 1 ? t.comingAsk.replace("{name}", nameOf(waiting[0]!)) : t.comingWhich }]);
      setConfirm(waiting.length > 0 ? "coming" : null);
    } else if (h.kind === "dial115") {
      setThread((prev) => [...prev, { role: "user", text: heard }, { role: "bot", text: t.dial115Ask }]);
      setConfirm("dial115");
    } else void askText(heard, true);
  });
  const nameOf = (a: Alert) => patients.find((p) => p.id === a.patientId)?.displayName ?? a.patientId;
  const waiting = alerts.filter((a) => a.status === "created" || a.status === "delivered");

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
    if (!mic.on) void mic.toggle();
  }, [listenNow]);

  const asked = useRef(false);
  useEffect(() => {
    if (!first || asked.current) return;
    asked.current = true;
    void askText(first, true);
  }, [first]);

  function askTyped() {
    if (!text.trim() || busy) return;
    setText("");
    return askText(text.trim(), false);
  }

  /** Spoken questions are answered aloud as well. */
  async function askText(q: string, aloud: boolean) {
    if (!q || busy) return;
    setConfirm(null);
    // Who is calling or coming is live app data: answer it here, not in the cloud.
    const live = /\bai\b.*(cần giúp|đang gọi|gọi cứu|đang đến|sẽ đến)/i.test(q.normalize("NFC"));
    if (live) {
      const a = answer(role === "patient" ? "who_coming" : "who_needs", { t, patient, patients, alert, alerts, fresh });
      setThread((prev) => [...prev, { role: "user", text: q }, { role: "bot", text: a, src: t.botFromApp }]);
      if (aloud) say(a, t.speechLang);
      return;
    }
    setThread((prev) => [...prev, { role: "user", text: q }]);
    setBusy(true);
    try {
      const r = await askPeep(token, q);
      if (r.urgent) setConfirm("dial115");
      if (aloud) say(r.answer, t.speechLang);
      setThread((prev) => [...prev, { role: "bot", text: r.answer, guard: r.source === "guard", src: r.source === "guard" ? t.askOutOfScope : r.source === "model" ? t.askFromModel : r.source === "talk" ? undefined : t.askFromGuide }]);
    } catch {
      setThread((prev) => [...prev, { role: "bot", text: t.askFailed, guard: true }]);
    } finally {
      setBusy(false);
    }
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
      {asking && <Countdown t={t} {...asking} onCall={() => { setAsking(null); onCall?.(asking.need); }} onStop={() => setAsking(null)} />}
      <View style={styles.bar}>
        {(mic.on || mic.problem) && <Text style={[shared.muted, styles.micNote]} accessibilityLiveRegion="polite">{mic.on ? mic.partial || `${t.voiceListening} ${t.micPrivacy}` : mic.problem}</Text>}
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
            <Pressable onPress={() => void mic.toggle()} disabled={busy} accessibilityRole="button" accessibilityLabel={mic.on ? t.voiceTapStop : t.micAsk} style={[styles.mic, mic.on && styles.micOn]}>
              <Icon name="mic" size={26} color={mic.on ? colors.onAccent : colors.fg} />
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
