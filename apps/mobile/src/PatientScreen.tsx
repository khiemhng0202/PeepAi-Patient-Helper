import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Alert } from "@peep/types";
import * as Haptics from "expo-haptics";
import { colors, shared } from "./theme";
import type { Strings } from "./i18n";
import { cancelGesture, DEMO_PATIENTS, getSignal, latestAlert, setNeed, simulate, type PatientSignal, type Session } from "./api";
import { NeedBoard } from "./NeedBoard";
import { CallProgress } from "./CallProgress";
import { SignalTrace } from "./SignalTrace";
import { Button, Enter, Icon, Notice, PatternGlyph } from "./ui";

type Note = { tone: "ok" | "danger"; text: string };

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
  const [note, setNote] = useState<Note | null>(null);
  const [tryNote, setTryNote] = useState<Note | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [signalFailed, setSignalFailed] = useState(false);
  const [signal, setSignal] = useState<PatientSignal | null>(null);
  // The need board stays up after the cancel window, until the call is pulled back.
  const [asking, setAsking] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  useEffect(() => {
    let live = true;
    setSignal(null);
    setSignalFailed(false);
    setTryNote(null);
    getSignal(session.token, patient.id)
      .then((s) => live && setSignal(s))
      .catch(() => live && setSignalFailed(true));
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
          setNote({ tone: "ok", text: t.windowEnded });
          return RETRACT_SECONDS;
        }
        return c - 1;
      });
    }, 1000);
  }

  async function callForHelp() {
    setPhase("sending");
    setNote(null);
    setTryNote(null);
    try {
      const res = await simulate(session.token, patient.id, "help");
      if (res.helpDetected) {
        await buzz();
        setAsking(true);
        setPhase("sent");
        startCountdown();
      } else {
        setPhase("idle");
        setNote({ tone: "danger", text: t.notDetected });
      }
    } catch {
      // Back to idle so the call button works again straight away.
      setPhase("idle");
      setNote({ tone: "danger", text: t.helpFailed });
    }
  }

  async function doCancel() {
    setCanceling(true);
    setNote(null);
    try {
      // The backend answers with the alert. It was only pulled back if the
      // status says so: the retract window may already have closed.
      const res = (await cancelGesture(session.token, patient.id)) as Partial<Alert> | null;
      timer.current && clearInterval(timer.current);
      setPhase("idle");
      if (res?.status === "cancelled") setAsking(false);
      setNote(res?.status === "cancelled" ? { tone: "ok", text: t.cancelled } : { tone: "danger", text: t.cancelTooLate });
    } catch {
      setNote({ tone: "danger", text: t.cancelFailed });
    } finally {
      setCanceling(false);
    }
  }

  async function tryNormal(scenario: string, label: string) {
    setTryNote(null);
    try {
      const res = await simulate(session.token, patient.id, scenario);
      setTryNote(res.helpDetected ? { tone: "danger", text: `${label}: ${t.helpTriggered}` } : { tone: "ok", text: `${label}: ${t.noAlert}` });
    } catch {
      setTryNote({ tone: "danger", text: t.tryFailed });
    }
  }

  return (
    <ScrollView contentContainerStyle={[shared.page, { paddingTop: 12 }]}>
      {/* Locked while a call is open, so Cancel always targets the same patient. */}
      <View style={styles.picker} accessibilityRole="radiogroup" accessibilityLabel={t.demoPatient}>
        {DEMO_PATIENTS.map((p) => {
          const on = patient.id === p.id;
          return (
            <Pressable
              key={p.id}
              onPress={() => {
                setPatient(p);
                setAsking(false);
                setNote(null);
              }}
              disabled={phase !== "idle"}
              style={[styles.seg, on && styles.segOn]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: phase !== "idle" }}
              aria-checked={on}
            >
              <Text style={[styles.segText, on && styles.segTextOn]}>{p.name}</Text>
            </Pressable>
          );
        })}
      </View>

      {phase !== "sent" ? (
        <View style={styles.stage}>
          <Text style={styles.listening}>{t.listening}</Text>
          <Pressable
            onPress={callForHelp}
            disabled={phase === "sending"}
            style={({ pressed }) => [styles.callBtn, (pressed || phase === "sending") && { backgroundColor: colors.dangerh }]}
            accessibilityRole="button"
            accessibilityLabel={phase === "sending" ? t.sending : t.callForHelp}
            accessibilityState={{ busy: phase === "sending", disabled: phase === "sending" }}
          >
            <Icon name="bell" size={52} color={colors.onAccent} />
            <Text style={styles.callText} maxFontSizeMultiplier={1.3}>{phase === "sending" ? t.sending : t.callForHelp}</Text>
          </Pressable>
        </View>
      ) : (
        <Enter style={styles.sentBox}>
          <View style={styles.sentIcon}>
            <Icon name="check" size={40} color={colors.onAccent} />
          </View>
          <Text style={styles.sentTitle} accessibilityRole="header" accessibilityLiveRegion="assertive">{t.sent}</Text>
          <Text style={styles.sentBody}>{t.sentBody}</Text>
          <Text style={styles.countdown}>
            {t.cancelWindow} {countdown}s
          </Text>
          <Button
            label={canceling ? t.sending : t.cancel}
            busy={canceling}
            onPress={doCancel}
            style={{ width: "100%", minHeight: 72, borderWidth: 2 }}
          />
        </Enter>
      )}

      {asking && <CallProgress key={`p-${patient.id}`} t={t} load={() => latestAlert(session.token, patient.id)} onClosed={() => setAsking(false)} />}
      {asking && <NeedBoard key={patient.id} t={t} send={(need) => setNeed(session.token, patient.id, need)} onClosed={() => setAsking(false)} />}

      {note && <Notice tone={note.tone} icon={note.tone === "danger" ? "alert" : "check"} style={{ marginTop: 16 }}>{note.text}</Notice>}

      <View style={[shared.card, { marginTop: 20 }]}>
        <View style={styles.patternRow}>
          {signal && <PatternGlyph id={signal.helpPatternId} />}
          <View style={{ flex: 1 }}>
            <Text style={shared.muted}>{t.yourPattern}</Text>
            <Text style={shared.h2} accessibilityRole="header">
              {(signal && t[`pattern_${signal.helpPatternId}` as keyof Strings]) || patient.help}
            </Text>
          </View>
        </View>
        {/* Timings follow packages/core/src/presets.ts. */}
        {signal && <Text style={styles.how}>{t[`how_${signal.helpPatternId}` as keyof Strings]}</Text>}
        <Text style={styles.recommended}>{t.recommendedBy}</Text>
        {signal ? (
          <View style={{ marginTop: 12 }} accessible accessibilityRole="image" accessibilityLabel={t.signalCaption}>
            <SignalTrace signal={signal} thresholdLabel={t.threshold} />
          </View>
        ) : (
          <Text style={[shared.muted, { marginTop: 12 }]}>{signalFailed ? t.signalFailed : t.signalLoading}</Text>
        )}
        <Text style={styles.caption}>{t.signalCaption}</Text>
      </View>

      {phase !== "sent" && (
        <View style={[shared.card, { marginTop: 16 }]}>
          <Text style={shared.body}>{t.tryNormal}</Text>
          <View style={styles.row}>
            <Button label={t.chewing} disabled={phase === "sending"} onPress={() => tryNormal("chewing", t.chewing)} style={styles.tryBtn} />
            <Button label={t.talking} disabled={phase === "sending"} onPress={() => tryNormal("talking", t.talking)} style={styles.tryBtn} />
          </View>
          {tryNote && <Notice tone={tryNote.tone} icon={tryNote.tone === "danger" ? "alert" : "check"} style={{ marginTop: 12 }}>{tryNote.text}</Notice>}
        </View>
      )}

      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  picker: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, backgroundColor: colors.raised },
  seg: { flex: 1, minHeight: 64, paddingHorizontal: 6, paddingVertical: 6, alignItems: "center", justifyContent: "center", borderRadius: 9, borderWidth: 2, borderColor: "transparent" },
  segOn: { backgroundColor: colors.card, borderColor: colors.accent },
  segText: { color: colors.mutedfg, fontSize: 17, lineHeight: 23, textAlign: "center" },
  segTextOn: { color: colors.accent, fontWeight: "700" },
  stage: { alignItems: "center", marginTop: 16 },
  listening: { color: colors.mutedfg, fontSize: 20, lineHeight: 28 },
  callBtn: { width: 256, height: 256, borderRadius: 128, borderWidth: 10, borderColor: "#F3C6C6", backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", gap: 8, padding: 16, marginTop: 12 },
  callText: { color: colors.onAccent, fontSize: 32, lineHeight: 40, fontWeight: "800", textAlign: "center" },
  sentBox: { alignItems: "center", marginTop: 16, padding: 20, borderRadius: 12, borderWidth: 2, borderColor: colors.ok, backgroundColor: colors.oksoft },
  sentIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.ok, alignItems: "center", justifyContent: "center" },
  sentTitle: { color: colors.ok, fontSize: 28, lineHeight: 36, fontWeight: "800", textAlign: "center", marginTop: 12 },
  sentBody: { color: colors.fg, fontSize: 20, lineHeight: 30, textAlign: "center", marginTop: 4 },
  countdown: { color: colors.fg, fontSize: 22, lineHeight: 30, fontWeight: "600", marginTop: 16, marginBottom: 10, fontVariant: ["tabular-nums"] },
  patternRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  how: { color: colors.fg, fontSize: 20, lineHeight: 30, marginTop: 12 },
  recommended: { color: colors.accent, fontSize: 18, lineHeight: 26, fontWeight: "600" },
  caption: { color: colors.mutedfg, fontSize: 17, lineHeight: 25, marginTop: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  tryBtn: { flexGrow: 1, flexBasis: 110 },
});
