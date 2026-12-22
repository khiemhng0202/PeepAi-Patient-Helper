import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Alert } from "@peep/types";
import { colors, shared } from "./theme";
import type { Strings } from "./i18n";
import { ackAlert, caregiverAlerts, DEMO_PATIENTS, type Session } from "./api";
import { Button, Chip, Enter, Icon, Notice, Wrap } from "./ui";

const nameOf = (id: string) => DEMO_PATIENTS.find((p) => p.id === id)?.name ?? id;
const whereOf = (id: string) => DEMO_PATIENTS.find((p) => p.id === id)?.where ?? "";
const hospitalOf = (id: string) => DEMO_PATIENTS.find((p) => p.id === id)?.hospital;
const contactsOf = (id: string) => DEMO_PATIENTS.find((p) => p.id === id)?.contacts ?? [];
const dial = (phone: string) => void Linking.openURL(`tel:${phone.replace(/[^0-9+]/g, "")}`);
const isOpen = (a: Alert) => a.status !== "resolved" && a.status !== "cancelled";

function age(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function CaregiverScreen({ session, t }: { session: Session; t: Strings }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [now, setNow] = useState(() => Date.now());
  // null until the first answer, so "no alerts" is never shown by mistake.
  const [online, setOnline] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const refetch = async () => {
      try {
        const a = await caregiverAlerts(session.token);
        if (live) {
          setAlerts(a);
          setOnline(true);
          setLoaded(true);
        }
      } catch {
        /* keep last */
        if (live) setOnline(false);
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
    setPending(a.id);
    setFailed(null);
    try {
      await ackAlert(session.token, a.id);
      setAlerts((prev) => prev.map((x) => (x.id === a.id ? { ...x, status: "acknowledged" } : x)));
    } catch {
      setFailed(a.id);
    } finally {
      setPending(null);
    }
  }

  const open = alerts.filter(isOpen).sort((a, b) => a.createdAt - b.createdAt);

  return (
    <ScrollView contentContainerStyle={shared.page}>
      <Wrap style={{ justifyContent: "space-between", marginBottom: 16 }}>
        <Text style={shared.h1} accessibilityRole="header">{t.alertsTitle}</Text>
        {online === true && <Chip tone="ok" icon="check">{t.online}</Chip>}
        {online === false && <Chip tone="warn" icon="offline">{t.offline}</Chip>}
      </Wrap>

      {online === false && (
        <Notice tone={loaded ? "warn" : "danger"} icon="offline" style={{ marginBottom: 16 }}>{loaded ? t.staleData : t.connectFailed}</Notice>
      )}
      {online === null && <Text style={shared.muted} accessibilityLiveRegion="polite">{t.loadingAlerts}</Text>}

      {loaded && open.length === 0 && (
        <View style={[shared.card, styles.empty]}>
          <Icon name="bell" size={36} color={colors.mutedfg} />
          <Text style={[shared.h2, { textAlign: "center" }]}>{t.noOpenAlerts}</Text>
          <Text style={[shared.muted, { textAlign: "center" }]}>{t.noOpenAlertsHint}</Text>
        </View>
      )}

      {open.map((a) => {
        const acked = a.status === "acknowledged";
        const fresh = a.status === "created" || a.status === "delivered";
        const hospital = hospitalOf(a.patientId);
        const contacts = contactsOf(a.patientId);
        const willEscalate = fresh && a.escalatesAt != null && a.escalatesAt > now;
        const atHospital = fresh && a.escalatesAt == null && a.notified.includes("dispatcher");
        return (
          <Enter key={a.id} style={[shared.card, styles.card, fresh && styles.cardFresh]}>
            <Wrap style={{ justifyContent: "space-between" }}>
              {fresh ? (
                <Chip tone="danger" icon="alert">{t.needsHelp}</Chip>
              ) : acked ? (
                <Chip tone="info" icon="check">{t.acknowledged}</Chip>
              ) : (
                <Chip tone="info" icon="truck">{t.dispatched}</Chip>
              )}
              <Text style={styles.age} accessibilityLabel={`${t.waited} ${age(now - a.createdAt)}`}>{age(now - a.createdAt)}</Text>
            </Wrap>
            <Text style={styles.name} accessibilityRole="header">{nameOf(a.patientId)}</Text>
            <Text style={styles.where}>{whereOf(a.patientId)}</Text>
            {a.repeatCount > 0 && <Text style={styles.repeat}>{t.calledTimes.replace("{n}", String(a.repeatCount + 1))}</Text>}

            {willEscalate && (
              <Notice tone="warn" icon="truck" style={{ marginTop: 12 }}>{t.willEscalate.replace("{t}", age(a.escalatesAt! - now))}</Notice>
            )}
            {atHospital && <Notice tone="info" icon="truck" style={{ marginTop: 12 }}>{t.atHospital}</Notice>}

            {acked ? (
              <Notice tone="ok" icon="check" style={{ marginTop: 14 }}>{t.ackedMessage}</Notice>
            ) : (
              <Button
                variant="primary"
                label={pending === a.id ? t.sending : t.onMyWay}
                busy={pending === a.id}
                onPress={() => onMyWay(a)}
                style={{ minHeight: 64, marginTop: 14 }}
              />
            )}
            {failed === a.id && !acked && <Notice tone="danger" icon="alert" style={{ marginTop: 12 }}>{t.ackFailed}</Notice>}

            {/* One-tap contacts: 115, the hospital, then each saved contact. */}
            <View style={styles.row}>
              <Button icon="phone" label={t.call115} hint={t.dials115} onPress={() => dial("115")} style={styles.callBtn} />
              {hospital && <Button icon="phone" label={hospital.name} hint={hospital.phone} onPress={() => dial(hospital.phone)} style={styles.callBtn} />}
              {contacts.map((c, i) => (
                <Button key={i} icon="phone" label={c.name} hint={c.phone} onPress={() => dial(c.phone)} style={styles.callBtn} />
              ))}
            </View>
          </Enter>
        );
      })}
      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", gap: 8, paddingVertical: 36 },
  card: { marginBottom: 16 },
  cardFresh: { borderWidth: 2, borderColor: colors.danger },
  age: { color: colors.fg, fontSize: 22, lineHeight: 28, fontWeight: "700", fontVariant: ["tabular-nums"] },
  name: { color: colors.fg, fontSize: 22, lineHeight: 30, fontWeight: "700", marginTop: 10 },
  where: { color: colors.mutedfg, fontSize: 17, lineHeight: 24 },
  repeat: { color: colors.danger, fontSize: 17, lineHeight: 24, fontWeight: "700", marginTop: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  callBtn: { flexGrow: 1, flexBasis: 140 },
});
