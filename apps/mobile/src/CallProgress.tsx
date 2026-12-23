import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Alert } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { Enter, Icon, Notice } from "./ui";

// Shows the caller where their call is: sent, delivered, someone has it.
// Nurse call buttons and pendants leave the caller guessing; this does not.
// Reads the call every few seconds; never changes it.

const POLL_MS = 3000;

export function CallProgress({ t, load, onClosed }: { t: Strings; load: () => Promise<Alert | null>; onClosed: () => void }) {
  const [alert, setAlert] = useState<Alert | null>(null);
  const [stale, setStale] = useState(false);
  const closed = useRef(onClosed);
  closed.current = onClosed;
  const read = useRef(load);
  read.current = load;

  useEffect(() => {
    let live = true;
    const tick = async () => {
      try {
        const a = await read.current();
        if (!live) return;
        setAlert(a);
        setStale(false);
        if (a && (a.status === "resolved" || a.status === "cancelled")) setTimeout(() => live && closed.current(), 8000);
      } catch {
        if (live) setStale(true);
      }
    };
    void tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);

  const steps: { label: string; at?: number }[] = [
    { label: t.stepSent, at: alert?.createdAt },
    { label: t.stepDelivered, at: alert?.deliveredAt },
    { label: t.stepAck, at: alert?.acknowledgedAt },
    ...(alert?.realertAt ? [{ label: t.stepAgain, at: alert.realertAt }] : []),
    ...(alert?.acknowledgedAt && !alert.realertAt ? [{ label: t.stepArrived, at: alert.arrivedAt }] : []),
    ...(alert?.dispatchedAt ? [{ label: t.stepDispatch, at: alert.dispatchedAt }] : []),
    alert?.status === "cancelled" ? { label: t.stepCancelled, at: alert.resolvedAt } : { label: t.stepDone, at: alert?.resolvedAt },
  ];
  const current = steps.reduce((n, s, i) => (s.at != null ? i : n), -1);

  return (
    <Enter style={[shared.card, { marginTop: 16 }]}>
      <Text style={shared.h2} accessibilityRole="header">{t.progressTitle}</Text>
      <View style={{ marginTop: 12, gap: 10 }} accessibilityLiveRegion="polite">
        {steps.map((s, i) => {
          const done = s.at != null;
          return (
            <View key={s.label} style={styles.row}>
              <View style={[styles.dot, done && styles.dotDone, i === current && styles.dotNow]}>
                {done && <Icon name="check" size={18} color={colors.onAccent} />}
              </View>
              <Text style={[styles.label, !done && { color: colors.mutedfg }, i === current && { fontWeight: "700" }]}>
                {s.label}
                {done && s.at ? `  ·  ${new Date(s.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : ""}
              </Text>
            </View>
          );
        })}
      </View>
      {stale && <Notice tone="warn" icon="alert" style={{ marginTop: 12 }}>{t.progressStale}</Notice>}
    </Enter>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  dotDone: { backgroundColor: colors.ok, borderColor: colors.ok },
  dotNow: { backgroundColor: colors.accent, borderColor: colors.accent },
  label: { flex: 1, color: colors.fg, fontSize: 19, lineHeight: 26, fontFamily: fonts.text },
});
