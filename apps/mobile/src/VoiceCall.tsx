import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import type { NeedId } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { Button, Icon, Notice } from "./ui";
import { EarsPanel, type Ears } from "./Ears";
import { COUNTDOWN, COUNTDOWN_UNSURE, interpret, type Heard } from "./voiceIntent";
import { canHearCries, canListen, listenOnce, loadFlag, saveFlag, say, stopSaying, type VoiceProblem } from "./voice";

// Calling by voice on the patient's phone. Someone nearby can say it, or the patient can
// cry out three times when words are not possible. Both lead to the same countdown, which
// calls unless a finger stops it. The big red button never goes away.

export const problemText = (p: VoiceProblem, t: Strings) => (p === "denied" ? t.voiceDenied : p === "offline" ? t.voiceOffline : p === "silent" ? t.voiceSilent : t.voiceFailed);

/** One tap, one sentence. */
export function useMic(t: Strings, onHeard: (alternatives: string[]) => void) {
  const [on, setOn] = useState(false);
  const [partial, setPartial] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const session = useRef<{ stop: () => void } | null>(null);
  // A call may open while someone is speaking: always act on the latest state.
  const heardRef = useRef(onHeard);
  heardRef.current = onHeard;
  useEffect(() => () => session.current?.stop(), []);

  /** Resolves with the problem, or null when a sentence was heard or it was stopped. */
  async function toggle(): Promise<VoiceProblem | null> {
    if (on) {
      session.current?.stop();
      return null;
    }
    setOn(true);
    setPartial("");
    setProblem(null);
    const s = listenOnce(t.speechLang, setPartial);
    session.current = s;
    try {
      const heard = await s.done;
      if (heard.length > 0) heardRef.current(heard);
      return null;
    } catch (e) {
      setProblem(problemText(e as VoiceProblem, t));
      return e as VoiceProblem;
    } finally {
      setOn(false);
      session.current = null;
    }
  }
  return { on, partial, problem, toggle };
}

/** Something the always-on ears heard, waiting to be acted on. */
export type Signal = { kind: "cry" } | { kind: "wake"; more: boolean };

export function VoiceCall({ t, open, ears, signal, onTaken, onCall, onNeed, onQuestion }: { t: Strings; open: boolean; ears: Ears; signal: Signal | null; onTaken: () => void; onCall: (need?: NeedId) => void; onNeed: (need: NeedId) => void; onQuestion: (text: string) => void }) {
  const [asking, setAsking] = useState<{ seconds: number; need?: NeedId; heard: string } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const mic = useMic(t, (alternatives) => act(interpret(alternatives, { role: "patient", open, purpose: "call" }), alternatives[0]!));

  function act(h: Heard, heard: string) {
    setHint(null);
    if (h.kind === "call") setAsking({ seconds: h.seconds, need: h.need, heard });
    else if (h.kind === "need") onNeed(h.need);
    else if (h.kind === "stop") setHint(open ? t.voiceStopOpen : t.voiceStop);
    else if (h.kind === "question") onQuestion(h.text);
  }

  useEffect(() => {
    if (!signal) return;
    onTaken();
    if (asking) return;
    if (signal.kind === "cry") {
      if (!open) setAsking({ seconds: COUNTDOWN, heard: t.cryHeard });
      return;
    }
    if (mic.on) return;
    const { more } = signal;
    void mic.toggle().then((problem) => {
      // Someone called PEEP on purpose and we could not hear the rest: do not let it drop.
      // Plain silence after the name alone is most likely a mishearing, so that one is let go.
      if (problem && !openRef.current && (problem !== "silent" || more)) setAsking({ seconds: COUNTDOWN_UNSURE, heard: t.wakeHeardOnly });
    });
  }, [signal]);
  const openRef = useRef(open);
  openRef.current = open;

  if (!canListen && !canHearCries) return null;
  return (
    <View style={{ width: "100%", gap: 10, marginTop: 16 }}>
      {canListen && (
        <>
          <Button icon="mic" label={mic.on ? t.voiceListening : open ? t.voiceNeed : t.voiceCall} hint={mic.on ? mic.partial || t.voiceTapStop : open ? t.voiceNeedHint : t.voiceCallHint} onPress={() => void mic.toggle()} style={[styles.big, mic.on && styles.live]} />
          {mic.problem && <Notice tone="warn" icon="alert">{mic.problem}</Notice>}
          {hint && <Notice tone="info" icon="bell">{hint}</Notice>}
        </>
      )}
      {canHearCries && <EarsPanel t={t} ears={ears} cry={!open} />}
      {asking && (
        <Countdown
          t={t}
          {...asking}
          onCall={() => {
            const need = asking.need;
            setAsking(null);
            onCall(need);
          }}
          onStop={() => {
            setAsking(null);
            setHint(t.voiceStopped);
          }}
        />
      )}
    </View>
  );
}

/** Calls when it reaches zero. Only a tap stops it. */
export function Countdown({ t, seconds, need, heard, onCall, onStop }: { t: Strings; seconds: number; need?: NeedId; heard: string; onCall: () => void; onStop: () => void }) {
  const [left, setLeft] = useState(seconds);
  const done = useRef(false);
  const callRef = useRef(onCall);
  callRef.current = onCall;
  const finish = (fn: () => void) => {
    if (done.current) return;
    done.current = true;
    stopSaying();
    fn();
  };
  useEffect(() => {
    say(t.countSay.replace("{n}", String(seconds)), t.speechLang);
    const end = Date.now() + seconds * 1000;
    const id = setInterval(() => {
      const n = Math.ceil((end - Date.now()) / 1000);
      setLeft(Math.max(0, n));
      if (n <= 0) {
        clearInterval(id);
        finish(() => callRef.current());
      }
    }, 200);
    return () => clearInterval(id);
  }, []);
  return (
    <Modal transparent visible animationType="none" onRequestClose={() => {}}>
      <View style={styles.veil}>
        <View style={styles.sheet} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Text style={styles.sheetTitle}>{t.countTitle.replace("{n}", String(left))}</Text>
          <Text style={[shared.muted, { textAlign: "center" }]}>{t.countHeard.replace("{text}", heard)}</Text>
          {need && <Text style={styles.sheetNeed}>{t.needLabel} {t[`need_${need}` as keyof Strings]}</Text>}
          <Pressable onPress={() => finish(onCall)} accessibilityRole="button" style={({ pressed }) => [styles.now, pressed && { backgroundColor: colors.dangerh }]}>
            <Icon name="bell" size={28} color={colors.onAccent} />
            <Text style={styles.nowText}>{t.countNow}</Text>
          </Pressable>
          <Button label={t.countStop} onPress={() => finish(onStop)} style={{ minHeight: 64, width: "100%", borderWidth: 2 }} />
        </View>
      </View>
    </Modal>
  );
}

/** "Phone speaks for me": a remembered switch. */
export function useSpeaker(key: string) {
  const [on, setOn] = useState(() => loadFlag(key, true));
  return { on, toggle: () => setOn((v) => (saveFlag(key, !v), v && stopSaying(), !v)) };
}

const styles = StyleSheet.create({
  big: { minHeight: 72, borderWidth: 2 },
  live: { borderColor: colors.danger, backgroundColor: colors.dangersoft },
  veil: { flex: 1, backgroundColor: "rgba(7,30,38,0.72)", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { width: "100%", maxWidth: 440, borderRadius: 18, backgroundColor: colors.card, padding: 20, gap: 14, alignItems: "center" },
  sheetTitle: { color: colors.danger, fontSize: 30, lineHeight: 38, fontWeight: "800", textAlign: "center", fontFamily: fonts.bold },
  sheetNeed: { color: colors.fg, fontSize: 20, lineHeight: 28, fontWeight: "700", textAlign: "center", fontFamily: fonts.bold },
  now: { width: "100%", minHeight: 80, borderRadius: 14, backgroundColor: colors.danger, flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "center" },
  nowText: { color: colors.onAccent, fontSize: 26, lineHeight: 34, fontWeight: "800", fontFamily: fonts.bold },
});
