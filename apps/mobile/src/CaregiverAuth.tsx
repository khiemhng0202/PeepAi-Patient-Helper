import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";
import { colors, shared } from "./theme";
import type { Strings } from "./i18n";
import { ApiError, login, register, type Session } from "./api";
import { Button, Notice } from "./ui";

/** Caregiver login and registration on one screen. Errors sit under the field. */
export function CaregiverAuth({ t, demo, onDone }: { t: Strings; demo: boolean; onDone: (s: Session) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState(demo ? "care1" : "");
  const [password, setPassword] = useState(demo ? "pw" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const s = mode === "register" ? await register(name.trim(), phone.trim(), password) : await login(phone.trim(), password);
      onDone(s);
    } catch (e) {
      if (e instanceof ApiError) setError({ field: e.field, message: e.message });
      else setError({ message: mode === "login" ? t.loginBad : t.connectFailed });
    } finally {
      setBusy(false);
    }
  }

  const fieldErr = (f: string) => (error?.field === f ? <Text style={styles.err}>{error.message}</Text> : null);

  return (
    <ScrollView contentContainerStyle={shared.page} keyboardShouldPersistTaps="handled">
      <Text style={[shared.h1, { marginBottom: 6 }]} accessibilityRole="header">{mode === "login" ? t.signIn : t.signUp}</Text>
      <Text style={[shared.muted, { marginBottom: 18 }]}>{t.caregiverHint}</Text>

      {demo && <Button variant="primary" label={t.useDemo} onPress={() => login("care1", "pw").then(onDone).catch(() => setError({ message: t.connectFailed }))} style={{ minHeight: 60, marginBottom: 20 }} />}

      {mode === "register" && (
        <Field label={t.fullNameLabel} value={name} onChange={setName}>{fieldErr("displayName")}</Field>
      )}
      <Field label={t.phoneLabel} value={phone} onChange={setPhone} keyboardType="phone-pad">{fieldErr("phone")}</Field>
      <Field label={t.passwordLabel} value={password} onChange={setPassword} secure>{fieldErr("password")}</Field>

      {error && !error.field && <Notice tone="danger" icon="alert" style={{ marginTop: 8 }}>{error.message}</Notice>}

      <Button variant="primary" label={mode === "login" ? t.signIn : t.createAccount} busy={busy} onPress={submit} style={{ minHeight: 56, marginTop: 18 }} />
      <Button
        label={mode === "login" ? t.toRegister : t.toLogin}
        onPress={() => {
          setMode(mode === "login" ? "register" : "login");
          setError(null);
          setPhone("");
          setPassword("");
        }}
        style={{ marginTop: 12 }}
      />
      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

function Field({
  label,
  value,
  onChange,
  secure,
  keyboardType,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  secure?: boolean;
  keyboardType?: KeyboardTypeOptions;
  children?: ReactNode;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
        placeholderTextColor={colors.control}
        accessibilityLabel={label}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.fg, fontSize: 17, lineHeight: 24, fontWeight: "600", marginBottom: 6 },
  // Inputs are solid, never glass (brief).
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, fontSize: 18, color: colors.fg },
  err: { color: colors.danger, fontSize: 15, lineHeight: 21, marginTop: 6, fontWeight: "600" },
});
