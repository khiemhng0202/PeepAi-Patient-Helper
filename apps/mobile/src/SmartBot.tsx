import { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Alert } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { callHelp, caregiverAlerts, me, myAlert, type MyAlert, type PatientWithHealth } from "./api";
import { Button, Icon, Notice } from "./ui";

// Matches the dashboard's SmartBot box: same logo, same bubbles. No typing in
// this version; large canned questions only.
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
}

// The one place answers are built from real app data. A real AI replaces this.
// It never gives medical advice, and never says help is coming unless someone
// has actually answered. No patient data leaves the phone.
function answer(key: QKey, { t, patient, patients, alert, alerts }: Ctx): string {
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

export function SmartBot({ token, role, t, onClose }: { token: string; role: "patient" | "caregiver"; t: Strings; onClose?: () => void }) {
  const [patient, setPatient] = useState<PatientWithHealth | null>(null);
  const [patients, setPatients] = useState<PatientWithHealth[]>([]);
  const [alert, setAlert] = useState<MyAlert | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [thread, setThread] = useState<{ role: "user" | "bot"; text: string }[]>([]);
  const [sent, setSent] = useState(false);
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
      } catch {
        /* keep last; answers may be stale */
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
    const a = answer(key, { t, patient, patients, alert, alerts });
    setThread((prev) => [...prev, { role: "user", text: q }, { role: "bot", text: a }]);
    requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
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
    <ScrollView ref={scroll} contentContainerStyle={[shared.page, { paddingTop: 10 }]} keyboardShouldPersistTaps="handled">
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
          <View key={i} style={[styles.bubble, m.role === "user" ? styles.user : styles.bot]}>
            <Text style={[styles.bubbleText, m.role === "user" && { color: colors.onAccent }]}>{m.text}</Text>
          </View>
        ))}
      </View>

      <View style={{ marginTop: 16, gap: 10 }}>
        {questions.map((k) => (
          <Button key={k} label={t[`q_${k}` as keyof Strings] as string} onPress={() => ask(k)} style={{ minHeight: 56 }} />
        ))}
      </View>
      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  logo: { width: 150, height: 36 },
  call: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 64, borderRadius: 14, backgroundColor: colors.danger, marginTop: 14 },
  callText: { color: colors.onAccent, fontSize: 22, fontWeight: "800", fontFamily: fonts.bold },
  bubble: { maxWidth: "88%", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  user: { alignSelf: "flex-end", backgroundColor: colors.accent },
  bot: { alignSelf: "flex-start", backgroundColor: colors.raised },
  bubbleText: { color: colors.fg, fontSize: 17, lineHeight: 25, fontFamily: fonts.text },
});
