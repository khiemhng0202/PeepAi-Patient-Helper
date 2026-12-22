import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { askPeep, type ChatReply } from "./api";
import { colors, shared } from "./theme";
import type { Strings } from "./i18n";
import { Button, Notice } from "./ui";

// "Hỏi PEEP", a full screen for patients and caregivers: how to use PEEP, never health advice. The server
// refuses health questions before any model sees them.

interface Turn {
  q: string;
  a?: ChatReply;
  failed?: boolean;
}

export function AskPeep({ t, token, starters }: { t: Strings; token: string; starters: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollView>(null);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setText("");
    setBusy(true);
    setTurns((x) => [...x.slice(-20), { q: question }]);
    try {
      const a = await askPeep(token, question);
      setTurns((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, a } : y)));
    } catch {
      setTurns((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, failed: true } : y)));
    } finally {
      setBusy(false);
    }
  }

  const last = turns.at(-1);
  const chips = last?.a?.suggestions.length ? last.a.suggestions : turns.length ? [] : starters;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={shared.page} keyboardShouldPersistTaps="handled">
      <Text style={shared.h1} accessibilityRole="header">{t.askTitle}</Text>
      <Text style={[shared.muted, { marginTop: 4 }]}>{t.askHint}</Text>

      {turns.map((x, i) => (
        <View key={i} style={{ marginTop: 12, gap: 8 }}>
          <Text style={styles.q}>{x.q}</Text>
          {x.a ? (
            <View style={[styles.a, x.a.source === "guard" && styles.aGuard]} accessibilityLiveRegion="polite">
              <Text style={styles.aText}>{x.a.answer}</Text>
              <Text style={styles.src}>{x.a.source === "guard" ? t.askOutOfScope : x.a.source === "model" ? t.askFromModel : t.askFromGuide}</Text>
            </View>
          ) : x.failed ? (
            <Notice tone="danger" icon="alert">{t.askFailed}</Notice>
          ) : (
            <Text style={shared.muted}>{t.askThinking}</Text>
          )}
        </View>
      ))}

      {chips.length > 0 && (
        <View style={styles.chips}>
          {chips.map((s) => (
            <Pressable key={s} onPress={() => void ask(s)} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.chip, pressed && { backgroundColor: colors.raised }]}>
              <Text style={styles.chipText}>{s}</Text>
            </Pressable>
          ))}
        </View>
      )}

      </ScrollView>
      <View style={styles.bar}>
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={setText}
          maxLength={500}
          placeholder={t.askPlaceholder}
          placeholderTextColor={colors.mutedfg}
          accessibilityLabel={t.askTitle}
          onSubmitEditing={() => void ask(text)}
          returnKeyType="send"
          style={styles.input}
        />
        <Button variant="primary" label={t.askSend} busy={busy} onPress={() => void ask(text)} style={{ minWidth: 88 }} />
      </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  q: { alignSelf: "flex-end", backgroundColor: colors.accentsoft, color: colors.accent, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, fontSize: 18, lineHeight: 25, maxWidth: "90%" },
  a: { backgroundColor: colors.bg, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 12 },
  aGuard: { backgroundColor: colors.warnsoft, borderColor: colors.warn },
  aText: { color: colors.fg, fontSize: 18, lineHeight: 26 },
  src: { color: colors.mutedfg, fontSize: 15, lineHeight: 21, marginTop: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  chip: { minHeight: 48, justifyContent: "center", borderWidth: 1, borderColor: colors.control, borderRadius: 24, paddingHorizontal: 14, backgroundColor: colors.card },
  chipText: { color: colors.fg, fontSize: 17, lineHeight: 23 },
  bar: { borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 10 },
  row: { flexDirection: "row", gap: 8, alignItems: "stretch", width: "100%", maxWidth: 560, alignSelf: "center" },
  input: { flex: 1, minWidth: 0, minHeight: 52, borderWidth: 1, borderColor: colors.control, borderRadius: 10, paddingHorizontal: 12, fontSize: 18, color: colors.fg, backgroundColor: colors.card },
});
