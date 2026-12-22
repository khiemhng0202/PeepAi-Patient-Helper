import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";
import type { PatientProfile } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { ApiError, createCaregiverPatient, pairCode } from "./api";
import { Button, Notice } from "./ui";

/** Three short steps, then the suggested pattern and the pairing code. */
export function AddPatient({ token, t, onDone }: { token: string; t: Strings; onDone: () => void }) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [dep, setDep] = useState<"standard" | "high">("standard");
  const [loc, setLoc] = useState("");
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [jaw, setJaw] = useState(false);
  const [conditions, setConditions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ patient: PatientProfile; code: string } | null>(null);

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      const patient = await createCaregiverPatient(token, {
        displayName: name.trim(),
        dependencyLevel: dep,
        locationType: "home",
        location: { address: loc.trim() },
        emergencyContacts: cName.trim() && cPhone.trim() ? [{ name: cName.trim(), phone: cPhone.trim() }] : [],
        involuntaryJawActivity: jaw,
        conditions: conditions.split(",").map((s) => s.trim()).filter(Boolean),
      });
      const pc = await pairCode(token, patient.id);
      setResult({ patient, code: pc.code });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.connectFailed);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const pn = (t[`pattern_${result.patient.helpPatternId}` as keyof Strings] as string) || "";
    return (
      <ScrollView contentContainerStyle={shared.page}>
        <Text style={[shared.h1, { marginBottom: 12 }]} accessibilityRole="header">{result.patient.displayName}</Text>
        <View style={[shared.card, styles.solid]}>
          <Text style={shared.muted}>{t.suggestedPattern}</Text>
          <Text style={shared.h2}>{pn}</Text>
          <Notice tone="info" icon="bell" style={{ marginTop: 10 }}>{t.patternPending}</Notice>
        </View>
        <View style={[shared.card, styles.solid, { marginTop: 16, alignItems: "center" }]}>
          <Text style={shared.muted}>{t.pairCodeTitle}</Text>
          <Text style={styles.bigCode}>{result.code}</Text>
          <Text style={[shared.muted, { textAlign: "center" }]}>{t.pairCodeNote}</Text>
        </View>
        <Button variant="primary" label={t.back} onPress={onDone} style={{ minHeight: 56, marginTop: 20 }} />
      </ScrollView>
    );
  }

  const canNext = (step === 1 && name.trim()) || step === 2 || step === 3;
  const titles = [t.stepWho, t.stepWhere, t.stepJaw];

  return (
    <ScrollView contentContainerStyle={shared.page} keyboardShouldPersistTaps="handled">
      <Text style={shared.muted}>{t.addPatient} · {step}/3</Text>
      <Text style={[shared.h1, { marginBottom: 18 }]} accessibilityRole="header">{titles[step - 1]}</Text>

      {step === 1 && (
        <>
          <Field label={t.patientNameLabel} value={name} onChange={setName} />
          <Text style={styles.label}>{t.depStandard} / {t.depHigh}</Text>
          <View style={styles.segRow}>
            <Seg on={dep === "standard"} label={t.depStandard} onPress={() => setDep("standard")} />
            <Seg on={dep === "high"} label={t.depHigh} onPress={() => setDep("high")} />
          </View>
        </>
      )}
      {step === 2 && (
        <>
          <Field label={t.locationLabel} value={loc} onChange={setLoc} />
          <Field label={t.contactNameLabel} value={cName} onChange={setCName} />
          <Field label={t.contactPhoneLabel} value={cPhone} onChange={setCPhone} keyboardType="phone-pad" />
        </>
      )}
      {step === 3 && (
        <>
          <Text style={styles.label}>{t.involuntaryJaw}</Text>
          <View style={styles.segRow}>
            <Seg on={!jaw} label={t.no} onPress={() => setJaw(false)} />
            <Seg on={jaw} label={t.yes} onPress={() => setJaw(true)} />
          </View>
          <View style={{ height: 14 }} />
          <Field label={t.conditionsLabel} value={conditions} onChange={setConditions} />
        </>
      )}

      {error && <Notice tone="danger" icon="alert" style={{ marginTop: 8 }}>{error}</Notice>}

      <View style={styles.nav}>
        {step > 1 && <Button label={t.back} onPress={() => setStep(step - 1)} style={{ flex: 1 }} />}
        {step < 3 ? (
          <Button variant="primary" label={t.nextStep} disabled={!canNext} onPress={() => setStep(step + 1)} style={{ flex: 1, minHeight: 56 }} />
        ) : (
          <Button variant="primary" label={t.finishAdd} busy={busy} disabled={!name.trim()} onPress={finish} style={{ flex: 1, minHeight: 56 }} />
        )}
      </View>
    </ScrollView>
  );
}

function Seg({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.seg, on && styles.segOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <Text style={[styles.segText, on && styles.segTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChange, keyboardType, children }: { label: string; value: string; onChange: (v: string) => void; keyboardType?: KeyboardTypeOptions; children?: ReactNode }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} keyboardType={keyboardType} autoCapitalize="none" style={styles.input} placeholderTextColor={colors.control} accessibilityLabel={label} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  solid: { backgroundColor: colors.card, borderColor: colors.border },
  label: { color: colors.fg, fontSize: 17, lineHeight: 24, fontWeight: "600", marginBottom: 6 },
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, fontSize: 18, color: colors.fg },
  segRow: { flexDirection: "row", gap: 10, marginBottom: 6 },
  seg: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card },
  segOn: { borderColor: colors.accent, backgroundColor: colors.accentsoft },
  segText: { color: colors.mutedfg, fontSize: 17, fontWeight: "600" },
  segTextOn: { color: colors.accent },
  nav: { flexDirection: "row", gap: 12, marginTop: 20 },
  bigCode: { color: colors.accent, fontSize: 44, lineHeight: 52, fontWeight: "800", letterSpacing: 6, marginVertical: 10, fontVariant: ["tabular-nums"], fontFamily: fonts.num },
});
