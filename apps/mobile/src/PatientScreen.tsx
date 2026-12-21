import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { colors } from "./theme";
import type { Strings } from "./i18n";
import { cancelGesture, DEMO_PATIENTS, getSignal, simulate, type PatientSignal, type Session } from "./api";
import { SignalTrace } from "./SignalTrace";

const RETRACT_SECONDS = 10;

async function buzz() {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    /* no-op on web */
  }
}

export function PatientScreen({ session, t }: { session: Session; t: Strings }) {
  const [patient, setPatient] = useState(DEMO_PATIENTS[0]!);
  const [phase, setPhase] = useState<"idle" | "sending" | "sent">("idle");
  const [countdown, setCountdown] = useState(RETRACT_SECONDS);
  const [note, setNote] = useState("");
  const [signal, setSignal] = useState<PatientSignal | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  useEffect(() => {
    let live = true;
    setSignal(null);
    getSignal(session.token, patient.id)
      .then((s) => live && setSignal(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [session.token, patient.id]);

  function startCountdown() {
    setCountdown(RETRACT_SECONDS);
    timer.current && clearInterval(timer.current);
    timer.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          timer.current && clearInterval(timer.current);
          setPhase("idle");
          return RETRACT_SECONDS;
        }
        return c - 1;
      });
    }, 1000);
  }

  async function callForHelp() {
    setPhase("sending");
    setNote("");
    const res = await simulate(session.token, patient.id, "help");
    if (res.helpDetected) {
      await buzz();
      setPhase("sent");
      startCountdown();
    } else {
      setPhase("idle");
    }
  }

  async function doCancel() {
    timer.current && clearInterval(timer.current);
    await cancelGesture(session.token, patient.id);
    setPhase("idle");
    setNote(t.cancel);
  }

  async function tryNormal(scenario: string, label: string) {
    const res = await simulate(session.token, patient.id, scenario);
    setNote(res.helpDetected ? `${label}: !` : `${label}: ${t.noAlert}`);
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.picker}>
        {DEMO_PATIENTS.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => setPatient(p)}
            style={[styles.chip, patient.id === p.id && styles.chipOn]}
            accessibilityRole="button"
          >
            <Text style={[styles.chipText, patient.id === p.id && styles.chipTextOn]}>{p.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.patternLabel}>{t.yourPattern}</Text>
      <Text style={styles.pattern}>{patient.help}</Text>
      <Text style={styles.recommended}>{t.recommendedBy}</Text>

      {signal && (
        <View style={styles.signalBox}>
          <Text style={styles.signalCaption}>{t.signalCaption}</Text>
          <SignalTrace signal={signal} height={130} />
        </View>
      )}

      {phase !== "sent" ? (
        <>
          <Text style={styles.listening}>● {t.listening}</Text>
          <Pressable
            onPress={callForHelp}
            disabled={phase === "sending"}
            style={styles.callBtn}
            accessibilityRole="button"
            accessibilityLabel={t.callForHelp}
          >
            <Text style={styles.callText}>{phase === "sending" ? t.sending : t.callForHelp}</Text>
          </Pressable>

          <Text style={styles.tryLabel}>{t.tryNormal}</Text>
          <View style={styles.row}>
            <Pressable onPress={() => tryNormal("chewing", t.chewing)} style={styles.smallBtn} accessibilityRole="button">
              <Text style={styles.smallText}>{t.chewing}</Text>
            </Pressable>
            <Pressable onPress={() => tryNormal("talking", t.talking)} style={styles.smallBtn} accessibilityRole="button">
              <Text style={styles.smallText}>{t.talking}</Text>
            </Pressable>
          </View>
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </>
      ) : (
        <View style={styles.sentBox}>
          <Text style={styles.sentTitle}>{t.sent}</Text>
          <Text style={styles.countdown}>
            {t.cancelWindow} {countdown}s
          </Text>
          <Pressable onPress={doCancel} style={styles.cancelBtn} accessibilityRole="button">
            <Text style={styles.cancelText}>{t.cancel}</Text>
          </Pressable>
        </View>
      )}

      <Text style={styles.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", padding: 20, paddingBottom: 60 },
  picker: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.raised },
  chipText: { color: colors.mutedfg, fontSize: 15 },
  chipTextOn: { color: colors.fg, fontWeight: "600" },
  patternLabel: { color: colors.mutedfg, marginTop: 28, fontSize: 14 },
  pattern: { color: colors.fg, fontSize: 24, fontWeight: "700", marginTop: 4 },
  recommended: { color: colors.accent, fontSize: 13, marginTop: 4, fontWeight: "600" },
  signalBox: { width: "100%", maxWidth: 440, marginTop: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 10 },
  signalCaption: { color: colors.mutedfg, fontSize: 12, marginBottom: 2, textAlign: "center" },
  listening: { color: colors.mutedfg, marginTop: 24, fontSize: 16 },
  callBtn: { width: 240, height: 240, borderRadius: 120, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", marginTop: 20 },
  callText: { color: colors.fg, fontSize: 30, fontWeight: "800", textAlign: "center" },
  tryLabel: { color: colors.mutedfg, marginTop: 36, fontSize: 13 },
  row: { flexDirection: "row", gap: 12, marginTop: 10 },
  smallBtn: { minHeight: 44, paddingHorizontal: 18, justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  smallText: { color: colors.fg, fontSize: 15 },
  note: { color: colors.mutedfg, marginTop: 14, textAlign: "center" },
  sentBox: { alignItems: "center", marginTop: 32, width: "100%", maxWidth: 360 },
  sentTitle: { color: colors.ok, fontSize: 20, fontWeight: "700", textAlign: "center" },
  countdown: { color: colors.fg, fontSize: 18, marginTop: 16 },
  cancelBtn: { minHeight: 64, width: "100%", borderRadius: 16, borderWidth: 2, borderColor: colors.warn, alignItems: "center", justifyContent: "center", marginTop: 16 },
  cancelText: { color: colors.warn, fontSize: 18, fontWeight: "700" },
  footer: { color: colors.mutedfg, fontSize: 12, marginTop: 44, textAlign: "center" },
});
