import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { colors } from "./src/theme";
import { strings, type Lang } from "./src/i18n";
import { login, type Session } from "./src/api";
import { PatientScreen } from "./src/PatientScreen";
import { CaregiverScreen } from "./src/CaregiverScreen";

type Role = "patient" | "caregiver" | null;

export function App() {
  const [lang, setLang] = useState<Lang>("vi");
  const [role, setRole] = useState<Role>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const t = strings[lang];

  async function choose(r: "patient" | "caregiver") {
    setBusy(true);
    try {
      const s = await login(r === "patient" ? "pat1" : "care1", "pw");
      setSession(s);
      setRole(r);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setRole(null);
    setSession(null);
  }

  return (
    <View style={styles.app}>
      <StatusBar style="light" />
      <View style={styles.topbar}>
        {role ? (
          <Pressable onPress={reset} style={styles.topBtn} accessibilityRole="button">
            <Text style={styles.topBtnText}>‹ {t.back}</Text>
          </Pressable>
        ) : (
          <Text style={styles.brand}>PEEP</Text>
        )}
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => setLang(lang === "vi" ? "en" : "vi")} style={styles.topBtn} accessibilityRole="button">
          <Text style={styles.topBtnText}>{lang === "vi" ? "EN" : "VI"}</Text>
        </Pressable>
      </View>

      {busy && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.fg} />
        </View>
      )}

      {!busy && !role && (
        <View style={styles.center}>
          <View style={styles.logo}>
            <View style={styles.logoDot} />
          </View>
          <Text style={styles.title}>PEEP</Text>
          <Text style={styles.subtitle}>{t.notReplace115}</Text>
          <Pressable onPress={() => choose("patient")} style={[styles.rolebtn, { backgroundColor: colors.accent }]} accessibilityRole="button">
            <Text style={styles.rolebtnText}>{t.iAmPatient}</Text>
          </Pressable>
          <Pressable onPress={() => choose("caregiver")} style={[styles.rolebtn, styles.rolebtnOutline]} accessibilityRole="button">
            <Text style={[styles.rolebtnText, { color: colors.fg }]}>{t.iAmCaregiver}</Text>
          </Pressable>
        </View>
      )}

      {!busy && role === "patient" && session && <PatientScreen session={session} t={t} />}
      {!busy && role === "caregiver" && session && <CaregiverScreen session={session} t={t} />}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.bg },
  topbar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 48, paddingBottom: 12 },
  brand: { color: colors.fg, fontWeight: "700", fontSize: 18 },
  topBtn: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  topBtnText: { color: colors.fg, fontSize: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  logo: { width: 56, height: 56, borderRadius: 16, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.accent, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  logoDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.accent },
  title: { color: colors.fg, fontSize: 44, fontWeight: "800", letterSpacing: 2 },
  subtitle: { color: colors.mutedfg, marginTop: 8, marginBottom: 40, textAlign: "center" },
  rolebtn: { width: "100%", maxWidth: 360, minHeight: 64, borderRadius: 16, alignItems: "center", justifyContent: "center", marginTop: 16 },
  rolebtnOutline: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  rolebtnText: { color: colors.bg, fontSize: 20, fontWeight: "700" },
});
