import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, SafeAreaView, ScrollView, StatusBar as NativeStatusBar, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { colors, shared } from "./src/theme";
import { strings, type Lang } from "./src/i18n";
import { login, type Session } from "./src/api";
import { PatientScreen } from "./src/PatientScreen";
import { AskPeep } from "./src/AskPeep";
import { CaregiverScreen } from "./src/CaregiverScreen";
import { Icon, Logo, Notice, type IconName } from "./src/ui";

type Role = "patient" | "caregiver" | null;

export function App() {
  const [lang, setLang] = useState<Lang>("vi");
  const [role, setRole] = useState<Role>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The chat opens over the role screen, which stays mounted so a live call keeps its state.
  const [chat, setChat] = useState(false);
  const t = strings[lang];

  async function choose(r: "patient" | "caregiver") {
    setBusy(true);
    setFailed(false);
    try {
      const s = await login(r === "patient" ? "pat1" : "care1", "pw");
      setSession(s);
      setRole(r);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setChat(false);
    setRole(null);
    setSession(null);
  }

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar style="light" />
      <View style={styles.topbar}>
        {role ? (
          <Pressable onPress={chat ? () => setChat(false) : reset} style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]} accessibilityRole="button">
            <Icon name="back" size={20} color={colors.onAccent} />
            <Text style={styles.topBtnText}>{t.back}</Text>
          </Pressable>
        ) : (
          <Text style={styles.brand}>PEEP AI</Text>
        )}
        <View style={{ flex: 1 }} />
        {role && !chat && (
          <Pressable onPress={() => setChat(true)} style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={t.askTitle}>
            <Icon name="chat" size={20} color={colors.onAccent} />
            <Text style={styles.topBtnText}>{t.askOpen}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => setLang(lang === "vi" ? "en" : "vi")}
          style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.topBtnText}>{lang === "vi" ? "English" : "Tiếng Việt"}</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        {busy && (
          <View style={styles.center} accessibilityLiveRegion="polite">
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={[shared.muted, { marginTop: 12 }]}>{t.connecting}</Text>
          </View>
        )}

        {!busy && !role && (
          <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
            <View style={styles.hero}>
              <View style={styles.heroInner}>
                <Logo size={60} />
                <Text style={styles.title} accessibilityRole="header">{t.tagline}</Text>
                <Text style={styles.subtitle}>{t.taglineBody}</Text>
              </View>
            </View>
            <View style={[shared.page, { paddingTop: 24 }]}>
              <Text style={[shared.h2, { marginBottom: 14 }]} accessibilityRole="header">{t.chooseRole}</Text>
              {failed && <Notice tone="danger" icon="offline" style={{ marginBottom: 16, width: "100%" }}>{t.connectFailed}</Notice>}
              <RoleButton icon="user" title={t.iAmPatient} hint={t.patientHint} onPress={() => choose("patient")} />
              <RoleButton icon="users" title={t.iAmCaregiver} hint={t.caregiverHint} onPress={() => choose("caregiver")} />
              <Text style={shared.footer}>{t.prototype} {t.notReplace115}</Text>
            </View>
          </ScrollView>
        )}

        {!busy && session && role && (
          <View style={{ flex: 1, display: chat ? "none" : "flex" }}>
            {role === "patient" ? <PatientScreen session={session} t={t} /> : <CaregiverScreen session={session} t={t} />}
          </View>
        )}
        {!busy && session && role && chat && (
          <AskPeep
            t={t}
            token={session.token}
            starters={role === "patient" ? [t.askPatient1, t.askPatient2, t.askPatient3] : [t.askStarter1, t.askStarter2, t.askStarter3]}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function RoleButton({ icon, title, hint, onPress }: { icon: IconName; title: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.role, pressed && { backgroundColor: colors.accentsoft }]}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
    >
      <View style={styles.roleIcon}>
        <Icon name={icon} size={30} color={colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.roleTitle}>{title}</Text>
        <Text style={shared.muted}>{hint}</Text>
      </View>
      <Icon name="chevron" color={colors.control} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // SafeAreaView handles iOS insets; Android needs the status bar height.
  app: { flex: 1, backgroundColor: colors.accent, paddingTop: Platform.OS === "android" ? NativeStatusBar.currentHeight ?? 0 : 0 },
  topbar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 0, backgroundColor: colors.accent },
  body: { flex: 1, backgroundColor: colors.bg },
  brand: { color: colors.onAccent, fontWeight: "700", fontSize: 20, paddingHorizontal: 8 },
  topBtn: { minHeight: 64, minWidth: 48, flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 10 },
  pressed: { backgroundColor: colors.accenth },
  topBtnText: { color: colors.onAccent, fontSize: 17, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  hero: { backgroundColor: colors.accent, paddingTop: 20, paddingBottom: 32 },
  heroInner: { width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 20 },
  title: { color: colors.onAccent, fontSize: 28, lineHeight: 36, fontWeight: "700", marginTop: 20 },
  subtitle: { color: colors.onDeepMuted, fontSize: 18, lineHeight: 28, marginTop: 8 },
  role: { width: "100%", minHeight: 96, flexDirection: "row", alignItems: "center", gap: 14, padding: 16, marginBottom: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.card },
  roleIcon: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.accentsoft, alignItems: "center", justifyContent: "center" },
  roleTitle: { color: colors.fg, fontSize: 20, lineHeight: 27, fontWeight: "700" },
});
