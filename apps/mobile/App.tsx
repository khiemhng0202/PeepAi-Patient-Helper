import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, SafeAreaView, ScrollView, StatusBar as NativeStatusBar, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { useFonts } from "expo-font";
import { colors, fonts, shared } from "./src/theme";
import { strings, type Lang, type Strings } from "./src/i18n";
import { ApiError, login, me, type Session } from "./src/api";
import { disablePush, startWorker } from "./src/push";
import { clearSession, loadSession, saveSession } from "./src/storage";
import { PatientScreen } from "./src/PatientScreen";
import { CaregiverScreen } from "./src/CaregiverScreen";
import { CaregiverAuth } from "./src/CaregiverAuth";
import { PatientPair } from "./src/PatientPair";
import { Button, Icon, Logo, Notice, type IconName } from "./src/ui";

type Role = "patient" | "caregiver";
const demo = process.env.EXPO_PUBLIC_DEMO === "1";
// The presentation page shows this app in two frames, one per role: ?demo=patient, ?demo=caregiver.
// Demo builds only, demo accounts only, and nothing is remembered.
const stage = demo && Platform.OS === "web" && typeof location !== "undefined" ? (["patient", "caregiver"] as const).find((r) => new URLSearchParams(location.search).get("demo") === r) ?? null : null;

export function App() {
  const [lang, setLang] = useState<Lang>("vi");
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<Role | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const [expired, setExpired] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const t = strings[lang];
  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro: require("./assets/fonts/BeVietnamPro-Regular.ttf"),
    "BeVietnamPro-Bold": require("./assets/fonts/BeVietnamPro-Bold.ttf"),
    Inter: require("./assets/fonts/Inter-SemiBold.ttf"),
  });
  const ready = fontsLoaded || !!fontError;

  // Reopen on the right screen after a restart. A patient's stored token is
  // checked; if the server no longer accepts it, never fail silently.
  useEffect(() => {
    if (stage) {
      login(stage === "patient" ? "pat1" : "care1", "pw")
        .then((s) => {
          setSession(s);
          setRole(stage);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
      return;
    }
    void startWorker();
    loadSession().then(async (stored) => {
      if (stored) {
        setRole(stored.role);
        if (stored.role === "patient") {
          try {
            await me(stored.session.token);
            setSession(stored.session);
          } catch (e) {
            if (e instanceof ApiError && e.status === 401) setLoggedOut(true);
            else setSession(stored.session);
          }
        } else {
          setSession(stored.session);
        }
      }
      setLoading(false);
    });
  }, []);

  async function authed(r: Role, s: Session) {
    setSession(s);
    setRole(r);
    setExpired(false);
    setLoggedOut(false);
    await saveSession({ session: s, role: r });
  }

  async function logout() {
    if (session && role === "caregiver") await disablePush(session.token);
    await clearSession();
    setSession(null);
    setRole(null);
    setLoggedOut(false);
    setConfirmLogout(false);
  }

  // A caregiver whose sign-in ended gets no more calls: show the sign-in page, never a calm list.
  const onExpired = useCallback(() => {
    void clearSession();
    setSession(null);
    setExpired(true);
  }, []);

  const atHome = !!session && !!role && !loggedOut;
  const canGoBack = !session && role !== null && !loggedOut;

  return (
    <View style={{ flex: 1 }}>
      <LinearGradient colors={[colors.grad1, colors.grad2, colors.grad3]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.app}>
        <StatusBar style="dark" />
        <View style={styles.topbar}>
          {canGoBack ? (
            <Pressable onPress={() => setRole(null)} style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]} accessibilityRole="button">
              <Icon name="back" size={20} color={colors.accent} />
              <Text style={styles.topBtnText}>{t.back}</Text>
            </Pressable>
          ) : (
            <Text style={styles.brand}>PEEP AI</Text>
          )}
          <View style={{ flex: 1 }} />
          {atHome && (
            <Pressable onPress={() => setConfirmLogout(true)} style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.topBtnText}>{t.logout}</Text>
            </Pressable>
          )}
          <Pressable onPress={() => setLang(lang === "vi" ? "en" : "vi")} style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.topBtnText}>{lang === "vi" ? "English" : "Tiếng Việt"}</Text>
          </Pressable>
        </View>

        <View style={styles.body}>
          {loading || !ready ? (
            <View style={styles.center} accessibilityLiveRegion="polite">
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={[shared.muted, { marginTop: 12 }]}>{t.loading}</Text>
            </View>
          ) : confirmLogout ? (
            <View style={[shared.page, { justifyContent: "center" }]}>
              <View style={[shared.card, styles.solidCard]}>
                <Text style={shared.h2} accessibilityRole="header">{t.logout}</Text>
                {role === "patient" && <Text style={[shared.body, { marginTop: 8 }]}>{t.logoutWarn}</Text>}
                <Button variant="primary" label={t.logout} onPress={logout} style={{ minHeight: 56, marginTop: 18 }} />
                <Button label={t.cancelAction} onPress={() => setConfirmLogout(false)} style={{ marginTop: 10 }} />
              </View>
            </View>
          ) : loggedOut ? (
            <LoggedOut
              t={t}
              onReset={() => {
                setLoggedOut(false);
                setSession(null);
                setRole("patient");
              }}
            />
          ) : session && role === "patient" ? (
            <PatientScreen session={session} t={t} onExpired={() => setLoggedOut(true)} />
          ) : session && role === "caregiver" ? (
            <CaregiverScreen session={session} t={t} onExpired={onExpired} onPush={() => { if (!stage) void saveSession({ session, role: "caregiver" }); }} />
          ) : role === "caregiver" ? (
            <View style={{ flex: 1 }}>
              {expired && <Notice tone="danger" icon="alert" style={{ marginHorizontal: 16, marginTop: 8 }}>{t.cut_expired}</Notice>}
              <CaregiverAuth t={t} demo={demo} onDone={(s) => authed("caregiver", s)} />
            </View>
          ) : role === "patient" ? (
            <PatientPair t={t} demo={demo} onDone={(s) => authed("patient", s)} />
          ) : (
            <RoleSelect t={t} onChoose={setRole} />
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

function RoleSelect({ t, onChoose }: { t: Strings; onChoose: (r: Role) => void }) {
  return (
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
        <RoleButton icon="user" title={t.iAmPatient} hint={t.patientHint} onPress={() => onChoose("patient")} />
        <RoleButton icon="users" title={t.iAmCaregiver} hint={t.caregiverHint} onPress={() => onChoose("caregiver")} />
        <Text style={shared.footer}>{t.prototype} {t.notReplace115}</Text>
      </View>
    </ScrollView>
  );
}

function LoggedOut({ t, onReset }: { t: Strings; onReset: () => void }) {
  return (
    <View style={[shared.page, { justifyContent: "center" }]}>
      <View style={[shared.card, styles.solidCard, { alignItems: "center" }]}>
        <Icon name="offline" size={40} color={colors.danger} />
        <Text style={[shared.h2, { textAlign: "center", marginTop: 12 }]} accessibilityRole="header">{t.loggedOutTitle}</Text>
        <Text style={[shared.body, { textAlign: "center", marginTop: 8 }]}>{t.loggedOutBody}</Text>
        <Button variant="primary" label={t.enterCodeTitle} onPress={onReset} style={{ minHeight: 56, marginTop: 20 }} />
      </View>
    </View>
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
  app: { flex: 1, backgroundColor: "transparent", paddingTop: Platform.OS === "android" ? NativeStatusBar.currentHeight ?? 0 : 0 },
  topbar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 0, backgroundColor: "transparent" },
  body: { flex: 1, backgroundColor: "transparent" },
  brand: { color: colors.accent, fontWeight: "700", fontSize: 20, paddingHorizontal: 8, fontFamily: fonts.bold },
  topBtn: { minHeight: 64, minWidth: 48, flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 10 },
  pressed: { backgroundColor: "rgba(255,255,255,0.45)" },
  topBtnText: { color: colors.accent, fontSize: 17, fontWeight: "600", fontFamily: fonts.bold },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  solidCard: { backgroundColor: colors.card, borderColor: colors.border },
  hero: { paddingTop: 20, paddingBottom: 32 },
  heroInner: { width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 20 },
  title: { color: colors.fg, fontSize: 28, lineHeight: 36, fontWeight: "700", marginTop: 20, fontFamily: fonts.bold },
  subtitle: { color: colors.fg, fontSize: 18, lineHeight: 28, marginTop: 8, fontFamily: fonts.text },
  role: { width: "100%", minHeight: 96, flexDirection: "row", alignItems: "center", gap: 14, padding: 16, marginBottom: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.glassBorder, backgroundColor: colors.glass },
  roleIcon: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.accentsoft, alignItems: "center", justifyContent: "center" },
  roleTitle: { color: colors.fg, fontSize: 20, lineHeight: 27, fontWeight: "700", fontFamily: fonts.bold },
});
