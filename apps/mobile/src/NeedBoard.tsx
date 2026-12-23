import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { NeedDetailId, NeedId } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { Button, Enter, Notice } from "./ui";
import { needText } from "./voiceAnswers";

// A scanning board for patients who cannot tap: the highlight steps through the
// needs and one bite picks the lit one. "Bite" is a button here because the
// sensor is simulated. A helper can tap a need directly.

const NEEDS: NeedId[] = ["pain", "breath", "thirst", "position", "toilet", "temperature", "fear", "other"];
const STEP_MS = 1800;

export function NeedBoard({ t, initial, send, onClosed }: { t: Strings; /** Already sent, e.g. by voice. */ initial?: { need: NeedId; detail?: NeedDetailId }; send: (need: NeedId) => Promise<unknown>; onClosed: () => void }) {
  const [lit, setLit] = useState(0);
  const [chosen, setChosen] = useState<NeedId | null>(initial?.need ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = (n: NeedId) => t[`need_${n}` as keyof Strings];

  useEffect(() => {
    if (chosen || busy) return;
    const id = setInterval(() => setLit((i) => (i + 1) % NEEDS.length), STEP_MS);
    return () => clearInterval(id);
  }, [chosen, busy]);

  async function pick(need: NeedId) {
    setBusy(true);
    setFailed(false);
    try {
      await send(need);
      setChosen(need);
    } catch (e) {
      // 409: the call was closed by staff in the meantime.
      if (e instanceof Error && e.message === "409") onClosed();
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (chosen) {
    return (
      <Enter style={[shared.card, { marginTop: 16, gap: 12 }]}>
        <Notice tone="ok" icon="check">{`${t.needSent} ${needText({ need: chosen, needDetail: chosen === initial?.need ? initial.detail : undefined }, t)}`}</Notice>
        <Button label={t.needChange} onPress={() => setChosen(null)} />
      </Enter>
    );
  }

  return (
    <Enter style={[shared.card, { marginTop: 16 }]}>
      <Text style={shared.h2} accessibilityRole="header">{t.needTitle}</Text>
      <Text style={[shared.muted, { marginTop: 4 }]}>{t.needHint}</Text>
      <View style={styles.grid} accessibilityRole="radiogroup">
        {NEEDS.map((n, i) => {
          const on = i === lit;
          return (
            <Pressable
              key={n}
              onPress={() => void pick(n)}
              disabled={busy}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: busy }}
              aria-checked={on}
              style={({ pressed }) => [styles.tile, on && styles.tileOn, pressed && { opacity: 0.85 }]}
            >
              <Text style={[styles.tileText, on && styles.tileTextOn]}>{label(n)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button variant="primary" label={t.biteSelect} busy={busy} onPress={() => void pick(NEEDS[lit]!)} style={{ marginTop: 14 }} />
      {failed && <Notice tone="danger" icon="alert" style={{ marginTop: 12 }}>{t.needFailed}</Notice>}
    </Enter>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  tile: { flexGrow: 1, flexBasis: 140, minHeight: 72, borderRadius: 12, borderWidth: 2, borderColor: colors.control, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", padding: 10 },
  tileOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  tileText: { color: colors.fg, fontSize: 20, lineHeight: 27, fontWeight: "600", textAlign: "center", fontFamily: fonts.text },
  tileTextOn: { color: colors.onAccent, fontFamily: fonts.bold, fontWeight: "700" },
});
