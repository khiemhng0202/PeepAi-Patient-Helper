import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { Alert } from "@peep/types";
import type { PatientWithHealth } from "./api";
import type { Strings } from "./i18n";
import { colors, fonts, shared } from "./theme";
import { Button, Enter, Notice } from "./ui";
import { card115, type Answer } from "./urgency";
import { canSpeak, isSpeaking, say, stopSaying } from "./voice";

/** Everything to say to 115 on one card, large enough to read while holding the phone. Never dials by itself. */
export function Card115View({ a, p, now, t, onClose }: { a: Alert; p?: PatientWithHealth; now: number; t: Strings; onClose: () => void }) {
  const [awake, setAwake] = useState<Answer>(null);
  const [breathing, setBreathing] = useState<Answer>(null);
  const card = card115(a, p, awake, breathing, now, t);
  return (
    <Enter style={styles.card}>
      <Text style={shared.h2} accessibilityRole="header">{t.c115_title}</Text>
      <Text style={[shared.muted, { marginTop: 2 }]}>{t.c115_hint}</Text>
      {card.ward && <Notice tone="info" icon="bell" style={{ marginTop: 10 }}>{t.c115_wardNote}</Notice>}
      <Ask label={t.c115_awakeQ} value={awake} onChange={setAwake} t={t} />
      <Ask label={t.c115_breathingQ} value={breathing} onChange={setBreathing} t={t} />
      {(awake === "no" || breathing === "no") && <Notice tone="danger" icon="phone" style={{ marginTop: 12 }}>{t.c115_stay}</Notice>}
      <View style={{ marginTop: 14 }}>
        {card.rows.map((r) => (
          <View key={r.label} style={styles.row}>
            <Text style={styles.label}>{r.label}</Text>
            <Text style={styles.value}>{r.value}</Text>
          </View>
        ))}
      </View>
      <Text style={[shared.muted, { marginTop: 8 }]}>{t.c115_also}</Text>
      <Button variant="primary" icon="phone" label={t.call115} hint={t.dials115} onPress={() => void Linking.openURL("tel:115")} style={{ minHeight: 64, marginTop: 14 }} />
      {canSpeak(t.speechLang) && (
        <Button icon="sound" label={t.c115_read} hint={t.c115_readHint} onPress={() => (isSpeaking() ? stopSaying() : void say(card.text, t.speechLang))} style={{ minHeight: 60, marginTop: 10 }} />
      )}
      <Button label={t.c115_close} onPress={onClose} style={{ minHeight: 52, marginTop: 10 }} />
    </Enter>
  );
}

function Ask({ label, value, onChange, t }: { label: string; value: Answer; onChange: (v: Answer) => void; t: Strings }) {
  const options: [Answer, string][] = [["yes", t.yes], ["no", t.no], [null, t.c115_unknown]];
  return (
    <View style={{ marginTop: 12 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.ask}>{label}</Text>
      <View style={styles.options}>
        {options.map(([v, text]) => (
          <Pressable key={text} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ checked: value === v }} style={[styles.option, value === v && styles.optionOn]}>
            <Text style={[styles.optionText, value === v && { color: colors.onAccent }]}>{text}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, padding: 14, borderRadius: 14, borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.card },
  row: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  label: { color: colors.mutedfg, fontSize: 15, lineHeight: 20, fontFamily: fonts.text },
  value: { color: colors.fg, fontSize: 20, lineHeight: 28, fontWeight: "700", fontFamily: fonts.bold },
  ask: { color: colors.fg, fontSize: 18, lineHeight: 26, fontWeight: "700", fontFamily: fonts.bold, marginBottom: 6 },
  options: { flexDirection: "row", gap: 8 },
  option: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 2, borderColor: colors.control, backgroundColor: colors.card },
  optionOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  optionText: { color: colors.fg, fontSize: 17, fontWeight: "700", fontFamily: fonts.bold },
});
