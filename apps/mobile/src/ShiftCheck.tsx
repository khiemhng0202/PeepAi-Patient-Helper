import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { me, type PatientWithHealth } from "./api";
import type { Strings } from "./i18n";
import { pushState } from "./push";
import { colors, fonts, shared } from "./theme";
import { Button, Enter, Icon } from "./ui";
import { sensorCheck, type Level } from "./urgency";
import { batteryPct, canHearCries, canSpeak, chimeDanger, loadJson, micLevels, saveJson } from "./voice";

// Half a minute at the start of a shift, so a broken sound or a lost sensor is found before
// somebody needs it. Rings only this phone: it never creates a call and records nothing.

const KEY = "shiftCheck";
const STALE_MS = 12 * 3600_000;
interface Saved {
  at: number;
  bad: number;
}
interface Row {
  id: string;
  level: Level | "busy";
  title: string;
  text: string;
}

export function ShiftCheck({ token, patients, soundOn, onSoundOn, t }: { token: string; patients: PatientWithHealth[]; soundOn: boolean; onSoundOn: () => void; t: Strings }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [heard, setHeard] = useState<"wait" | "ask" | "yes" | "no">("wait");
  const [last, setLast] = useState<Saved | null>(() => loadJson<Saved | null>(KEY, null));
  const run = useRef(0);
  useEffect(() => () => void run.current++, []);

  const put = (r: Row) => setRows((prev) => [...prev.filter((x) => x.id !== r.id), r]);

  async function start() {
    const id = ++run.current;
    const live = () => run.current === id;
    setOpen(true);
    setRows([]);
    setHeard("wait");
    put({ id: "net", level: "busy", title: t.chk_net, text: t.chk_busy });
    const from = Date.now();
    try {
      await Promise.race([me(token), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 8000))]);
      const ms = Date.now() - from;
      if (live()) put({ id: "net", level: ms > 3000 ? "warn" : "ok", title: t.chk_net, text: ms > 3000 ? t.chk_netSlow : t.chk_netOk });
    } catch {
      if (live()) put({ id: "net", level: "bad", title: t.chk_net, text: t.chk_netBad });
    }
    const pct = await batteryPct();
    if (!live()) return;
    put({ id: "bat", title: t.chk_battery, ...(pct == null ? { level: "warn" as const, text: t.chk_batteryUnknown } : { level: pct.level <= 20 && !pct.charging ? ("bad" as const) : ("ok" as const), text: t.chk_batteryValue.replace("{n}", String(pct.level)) + (pct.level <= 20 && !pct.charging ? ` ${t.chk_batteryLow}` : "") }) });
    put({ id: "sensor", title: t.chk_sensor, ...sensorCheck(patients, t) });
    put({ id: "voice", title: t.chk_voice, ...(canSpeak(t.speechLang) ? { level: "ok" as const, text: t.chk_voiceOk } : { level: "warn" as const, text: t.speakNoVoice }) });
    const push = pushState();
    put({ id: "push", title: t.push_title, level: push === "on" ? "ok" : "warn", text: push === "on" ? t.chk_pushOn : push === "homescreen" ? t.push_home : push === "denied" ? t.push_denied : push === "unsupported" ? t.chk_pushNo : t.chk_pushOff });
    if (canHearCries) {
      put({ id: "mic", level: "busy", title: t.chk_mic, text: t.chk_micSay });
      const got = await micLevels(4000);
      if (!live()) return;
      put({ id: "mic", title: t.chk_mic, ...(got === "denied" ? { level: "warn" as const, text: t.chk_micDenied } : got > 8 ? { level: "ok" as const, text: t.chk_micOk } : { level: "warn" as const, text: t.chk_micQuiet }) });
    }
    chimeDanger();
    setHeard("ask");
  }

  function answer(ok: boolean) {
    setHeard(ok ? "yes" : "no");
    const saved = { at: Date.now(), bad: rows.filter((r) => r.level === "bad").length + (ok ? 0 : 1) + (soundOn ? 0 : 1) };
    saveJson(KEY, saved);
    setLast(saved);
  }

  const stale = !last || Date.now() - last.at > STALE_MS;
  const when = last ? new Date(last.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "";
  const hint = stale ? t.chk_due : (last!.bad > 0 ? t.chk_lastBad.replace("{n}", String(last!.bad)) : t.chk_lastOk).replace("{time}", when);

  if (!open) return <Button icon={stale || last!.bad > 0 ? "alert" : "check"} label={t.chk_title} hint={hint} onPress={() => void start()} style={{ minHeight: 64, marginBottom: 12 }} />;

  const order = ["net", "bat", "sensor", "voice", "push", "mic"];
  const all: Row[] = [...rows].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (heard === "yes" || heard === "no") all.push({ id: "sound", title: t.chk_sound, level: heard === "yes" ? "ok" : "bad", text: heard === "yes" ? t.chk_soundOk : t.chk_soundBad });
  if (!soundOn) all.push({ id: "alert", title: t.alertSound, level: "bad", text: t.chk_alertOff });
  return (
    <Enter style={[shared.card, { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 12 }]}>
      <Text style={shared.h2} accessibilityRole="header">{t.chk_title}</Text>
      <Text style={[shared.muted, { marginTop: 2 }]}>{t.chk_hint}</Text>
      <View style={{ marginTop: 10, gap: 10 }} accessibilityLiveRegion="polite">
        {all.map((r) => (
          <View key={r.id} style={styles.row}>
            <View style={{ marginTop: 3 }}><Icon name={r.level === "ok" ? "check" : r.level === "busy" ? "bell" : "alert"} color={r.level === "ok" ? colors.ok : r.level === "bad" ? colors.danger : r.level === "busy" ? colors.accent : colors.warn} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{r.title}</Text>
              <Text style={styles.text}>{r.text}</Text>
            </View>
          </View>
        ))}
      </View>
      {!soundOn && <Button icon="sound" label={t.chk_turnOn} onPress={onSoundOn} style={{ minHeight: 56, marginTop: 12 }} />}
      {heard === "ask" && (
        <View style={{ marginTop: 14 }}>
          <Text style={styles.title}>{t.chk_soundAsk}</Text>
          <View style={styles.pair}>
            <Button variant="primary" label={t.yes} onPress={() => answer(true)} style={styles.half} />
            <Button label={t.no} onPress={() => answer(false)} style={styles.half} />
          </View>
          <Button icon="sound" label={t.chk_again} onPress={chimeDanger} style={{ minHeight: 52, marginTop: 10 }} />
        </View>
      )}
      {(heard === "yes" || heard === "no") && (
        <>
          <Text style={[shared.muted, { marginTop: 12 }]}>{pushState() === "on" ? t.chk_keepOpenPush : t.chk_keepOpen}</Text>
          <Button label={t.chk_close} onPress={() => setOpen(false)} style={{ minHeight: 56, marginTop: 10 }} />
        </>
      )}
    </Enter>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  title: { color: colors.fg, fontSize: 18, lineHeight: 26, fontWeight: "700", fontFamily: fonts.bold },
  text: { color: colors.fg, fontSize: 17, lineHeight: 24, fontFamily: fonts.text },
  pair: { flexDirection: "row", gap: 10, marginTop: 8 },
  half: { flex: 1, minHeight: 56 },
});
