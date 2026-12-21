import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Alert } from "@peep/types";
import { colors } from "./theme";
import type { Strings } from "./i18n";
import { ackAlert, caregiverAlerts, DEMO_PATIENTS, type Session } from "./api";

const nameOf = (id: string) => DEMO_PATIENTS.find((p) => p.id === id)?.name ?? id;
const whereOf = (id: string) => DEMO_PATIENTS.find((p) => p.id === id)?.where ?? "";
const isOpen = (a: Alert) => a.status !== "resolved" && a.status !== "cancelled";

function age(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function CaregiverScreen({ session, t }: { session: Session; t: Strings }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    const refetch = async () => {
      try {
        const a = await caregiverAlerts(session.token);
        if (live) setAlerts(a);
      } catch {
        /* keep last */
      }
    };
    void refetch();
    const poll = setInterval(refetch, 3000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      live = false;
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [session.token]);

  async function onMyWay(a: Alert) {
    await ackAlert(session.token, a.id);
    setAlerts((prev) => prev.map((x) => (x.id === a.id ? { ...x, status: "acknowledged" } : x)));
  }

  const open = alerts.filter(isOpen).sort((a, b) => a.createdAt - b.createdAt);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      {open.length === 0 && <Text style={styles.empty}>{t.noOpenAlerts}</Text>}
      {open.map((a) => {
        const acked = a.status === "acknowledged";
        return (
          <View key={a.id} style={[styles.card, { borderColor: acked ? colors.border : colors.danger }]}>
            <View style={styles.cardHead}>
              <Text style={styles.name}>{nameOf(a.patientId)}</Text>
              <Text style={styles.age}>{age(now - a.createdAt)}</Text>
            </View>
            <Text style={styles.where}>{whereOf(a.patientId)}</Text>
            {a.repeatCount > 0 && <Text style={styles.repeat}>×{a.repeatCount + 1}</Text>}

            <Pressable
              onPress={() => onMyWay(a)}
              disabled={acked}
              style={[styles.primary, acked && styles.primaryDone]}
              accessibilityRole="button"
            >
              <Text style={[styles.primaryText, acked && { color: colors.ok }]}>
                {acked ? `✓ ${t.acknowledged}` : t.onMyWay}
              </Text>
            </Pressable>

            <View style={styles.row}>
              <Pressable onPress={() => Linking.openURL("tel:115")} style={styles.callBtn} accessibilityRole="button">
                <Text style={styles.callText}>{t.callPatient}</Text>
              </Pressable>
              <Pressable onPress={() => Linking.openURL("tel:115")} style={styles.callBtn} accessibilityRole="button">
                <Text style={styles.callText}>{t.callHospital}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
      <Text style={styles.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 60 },
  empty: { color: colors.mutedfg, textAlign: "center", marginTop: 60, fontSize: 16 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  name: { color: colors.fg, fontSize: 20, fontWeight: "700" },
  age: { color: colors.mutedfg, fontSize: 18, fontVariant: ["tabular-nums"] },
  where: { color: colors.mutedfg, marginTop: 2 },
  repeat: { color: colors.danger, fontWeight: "700", marginTop: 6 },
  primary: { minHeight: 56, borderRadius: 14, backgroundColor: colors.ok, alignItems: "center", justifyContent: "center", marginTop: 14 },
  primaryDone: { backgroundColor: colors.raised },
  primaryText: { color: colors.bg, fontSize: 18, fontWeight: "700" },
  row: { flexDirection: "row", gap: 12, marginTop: 12 },
  callBtn: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  callText: { color: colors.fg, fontSize: 15 },
  footer: { color: colors.mutedfg, fontSize: 12, marginTop: 24, textAlign: "center" },
});
