import { useState } from "react";
import { View } from "react-native";
import { pushTest } from "./api";
import type { Strings } from "./i18n";
import { disablePush, enablePush, pushState } from "./push";
import { Button, Notice } from "./ui";

/** Turn on alerts for a closed app, then prove it with one test. */
export function PushPanel({ token, t, onChange }: { token: string; t: Strings; onChange: () => void }) {
  const [state, setState] = useState(pushState);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "ok" | "danger" | "info"; text: string } | null>(null);
  if (state === "unsupported") return null;
  const hint = { homescreen: t.push_home, denied: t.push_denied, off: t.push_off, on: t.push_on }[state];

  async function toggle() {
    setBusy(true);
    setNote(null);
    try {
      if (state === "on") {
        await disablePush(token);
        setState("off");
      } else {
        const s = await enablePush(token);
        setState(s);
        if (s === "on") setNote({ tone: "info", text: t.push_try });
      }
      onChange();
    } catch {
      setNote({ tone: "danger", text: t.push_failed });
    } finally {
      setBusy(false);
    }
  }
  async function test() {
    setBusy(true);
    try {
      const { sent } = await pushTest(token);
      setNote(sent > 0 ? { tone: "ok", text: t.push_sent } : { tone: "danger", text: t.push_failed });
    } catch {
      setNote({ tone: "danger", text: t.push_failed });
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ marginBottom: 12 }}>
      <Button icon={state === "on" ? "check" : "bell"} label={t.push_title} hint={hint} busy={busy} disabled={busy || state === "homescreen" || state === "denied"} onPress={() => void toggle()} style={{ minHeight: 64 }} />
      {state === "on" && <Button label={t.push_test} disabled={busy} onPress={() => void test()} style={{ minHeight: 52, marginTop: 8 }} />}
      {note && <Notice tone={note.tone} icon={note.tone === "danger" ? "alert" : "bell"} style={{ marginTop: 8 }}>{note.text}</Notice>}
    </View>
  );
}
