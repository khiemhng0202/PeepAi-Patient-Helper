import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { ApiError, login, pair, type PatientWithHealth, type Session } from "./api";
import { Button, Notice } from "./ui";

/** Patient phone: enter the caregiver's 6-digit code, then confirm who they are. */
export function PatientPair({ t, demo, onDone }: { t: Strings; demo: boolean; onDone: (s: Session) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ session: Session; patient: PatientWithHealth } | null>(null);
  const inputRef = useRef<TextInput>(null);

  async function submit() {
    if (code.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const res = await pair(code);
      setPending({ session: { token: res.token, user: res.user }, patient: res.patient });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.pairBad);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  // The wrong phone is never paired: confirm the name before opening the home.
  if (pending) {
    return (
      <View style={[shared.page, { justifyContent: "center" }]}>
        <Text style={[shared.h1, { textAlign: "center", fontSize: 30, lineHeight: 38, marginBottom: 28 }]} accessibilityRole="header">
          {t.confirmPatientQ.replace("{name}", pending.patient.displayName)}
        </Text>
        <Button variant="primary" label={t.confirmYes} onPress={() => onDone(pending.session)} style={{ minHeight: 64, marginBottom: 12 }} />
        <Button
          label={t.confirmNo}
          onPress={() => {
            setPending(null);
            setCode("");
          }}
          style={{ minHeight: 56 }}
        />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={shared.page} keyboardShouldPersistTaps="handled">
      <Text style={[shared.h1, { marginBottom: 6 }]} accessibilityRole="header">{t.enterCodeTitle}</Text>
      {demo && <Button variant="primary" label={t.useDemo} onPress={() => login("pat1", "pw").then(onDone).catch(() => setError(t.connectFailed))} style={{ minHeight: 60, marginTop: 12, marginBottom: 20 }} />}
      <Text style={[shared.muted, { marginBottom: 24 }]}>{t.enterCodeHint}</Text>

      <Pressable onPress={() => inputRef.current?.focus()} style={styles.boxRow} accessibilityLabel={t.enterCodeTitle}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.box, i === code.length && styles.boxActive]}>
            <Text style={styles.boxText}>{code[i] ?? ""}</Text>
          </View>
        ))}
        <TextInput
          ref={inputRef}
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          autoFocus
          caretHidden
          style={styles.hiddenInput}
          accessibilityElementsHidden
        />
      </Pressable>

      {error && <Notice tone="danger" icon="alert" style={{ marginTop: 16 }}>{error}</Notice>}

      <Button variant="primary" label={t.signIn} busy={busy} disabled={code.length !== 6} onPress={submit} style={{ minHeight: 64, marginTop: 20 }} />
      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  boxRow: { flexDirection: "row", gap: 8, justifyContent: "center", position: "relative" },
  box: { flex: 1, maxWidth: 56, height: 68, borderRadius: 12, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  boxActive: { borderColor: colors.accent },
  boxText: { color: colors.fg, fontSize: 30, lineHeight: 38, fontWeight: "700", fontVariant: ["tabular-nums"], fontFamily: fonts.num },
  // A full-cover transparent input catches the keyboard and taps across the row.
  hiddenInput: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0, color: "transparent" },
});
