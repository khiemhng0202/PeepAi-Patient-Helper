import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import type { NeedDetailId, NeedId } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { Button, Icon, Notice } from "./ui";
import { EarsPanel, type Ears } from "./Ears";
import { needText } from "./voiceAnswers";
import { COUNTDOWN, COUNTDOWN_DANGER, COUNTDOWN_UNSURE, detailsOf, interpret, readDetail, topicOf, type Heard } from "./voiceIntent";
import { canHearCries, canListen, ding, listenOnce, loadFlag, saveFlag, say, stopSaying, type VoiceProblem } from "./voice";

// Calling by voice on the patient's phone. Someone nearby can say it, or the patient can
// cry out three times when words are not possible. Both lead to the same countdown, which
// calls unless a finger stops it. The big red button never goes away.

export const problemText = (p: VoiceProblem, t: Strings) => (p === "denied" ? t.voiceDenied : p === "offline" ? t.voiceOffline : p === "silent" ? t.voiceSilent : t.voiceFailed);

/** What a spoken call asked for. `calm`: no words of danger, so there is time for a second question. */
export interface Plea {
  need?: NeedId;
  detail?: NeedDetailId;
  calm: boolean;
}
export type Asking = { seconds: number; need?: NeedId; detail?: NeedDetailId; heard: string };
export const pleaOf = (a: Asking): Plea => ({ need: a.need, detail: a.detail, calm: a.seconds !== COUNTDOWN_DANGER });
export const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The microphone for one sentence at a time. */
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
    if (session.current) {
      session.current.stop();
      return null;
    }
    const r = await listen();
    if (typeof r === "string") return r;
    if (r.length > 0) heardRef.current(r);
    return null;
  }

  /** Listen to one sentence: the guesses, best first; empty when it was stopped; or the problem. */
  async function listen(): Promise<string[] | VoiceProblem> {
    setOn(true);
    setPartial("");
    setProblem(null);
    const s = listenOnce(t.speechLang, setPartial);
    session.current = s;
    try {
      return await s.done;
    } catch (e) {
      setProblem(problemText(e as VoiceProblem, t));
      return e as VoiceProblem;
    } finally {
      setOn(false);
      session.current = null;
    }
  }
  return { on, partial, problem, toggle, listen, stop: () => session.current?.stop() };
}

/** Something the always-on ears heard, waiting to be acted on. */
export type Signal = { kind: "cry" } | { kind: "wake"; more: boolean };

export function VoiceCall({ t, open, ears, signal, onTaken, onCall, onNeed, onQuestion }: { t: Strings; open: boolean; ears: Ears; signal: Signal | null; onTaken: () => void; onCall: (p: Plea) => void; onNeed: (p: Plea) => void; onQuestion: (text: string, unsure: boolean) => void }) {
  const [asking, setAsking] = useState<Asking | null>(null);
  // Said to "PEEP ơi" rather than after a tap on the button for calling.
  const woken = useRef(false);
  const [hint, setHint] = useState<string | null>(null);
  const mic = useMic(t, (alternatives) => act(interpret(alternatives, { role: "patient", open, purpose: woken.current ? "wake" : "call" }), alternatives[0]!));

  function act(h: Heard, heard: string) {
    setHint(null);
    if (h.kind === "call") setAsking({ seconds: h.seconds, need: h.need, detail: h.detail, heard });
    else if (h.kind === "need") onNeed({ need: h.need, detail: h.detail, calm: true });
    else if (h.kind === "stop") setHint(open ? t.voiceStopOpen : t.voiceStop);
    else if (h.kind === "question") onQuestion(h.text, !!h.unsure);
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
    woken.current = true;
    void mic.toggle().then((problem) => {
      woken.current = false;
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
            const p = pleaOf(asking);
            setAsking(null);
            onCall(p);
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

/**
 * The second question after a spoken call: "Đau ở đâu?". The call is already out, so nothing
 * waits for the answer; buttons stay for a helper or for when the words are not understood.
 */
export function FollowUp({ t, need, after, send, onClose }: { t: Strings; /** Missing: ask what is needed first. */ need?: NeedId; /** Wait for this sentence to end. */ after: Promise<unknown>; send: (need: NeedId, detail?: NeedDetailId) => Promise<unknown>; onClose: (next?: NeedId) => void }) {
  const mic = useMic(t, () => {});
  const [failed, setFailed] = useState(false);
  const live = useRef(true);
  const options = need ? detailsOf(need) : [];
  const question = need ? (t[`ask_${need}` as keyof Strings] as string) : t.askNeed;

  async function pick(n: NeedId, detail?: NeedDetailId) {
    live.current = false;
    mic.stop();
    try {
      await send(n, detail);
      onClose(need || detail ? undefined : n);
    } catch {
      setFailed(true);
    }
  }

  useEffect(() => {
    live.current = true;
    void (async () => {
      await after;
      for (let i = 0; i < 2 && live.current; i++) {
        await say(i === 0 ? question : t.askAgain, t.speechLang);
        if (!live.current) return;
        ding();
        await pause(400);
        if (!live.current) return;
        const r = await mic.listen();
        if (!live.current) return;
        if (typeof r === "string") {
          if (r === "silent") continue;
          return;
        }
        if (r.length === 0 || topicOf(r[0]!, "patient") === "bye") return;
        if (need) {
          const d = r.map((x) => readDetail(need, x)).find(Boolean);
          if (d) return void pick(need, d);
        } else {
          const h = interpret(r, { role: "patient", open: true });
          if (h.kind === "need") return void pick(h.need, h.detail);
        }
      }
    })();
    return () => {
      live.current = false;
    };
  }, []);

  return (
    <View style={[shared.card, { marginTop: 16, gap: 12 }]}>
      <Text style={shared.h2} accessibilityRole="header">{question}</Text>
      <Text style={shared.muted} accessibilityLiveRegion="polite">{mic.on ? mic.partial || t.voiceListening : mic.problem ?? t.askTapOr}</Text>
      {options.length > 0 && (
        <View style={styles.options}>
          {options.map((d) => (
            <Button key={d} label={t[`detail_${d}` as keyof Strings] as string} onPress={() => void pick(need!, d)} style={styles.option} />
          ))}
        </View>
      )}
      {failed && <Notice tone="danger" icon="alert">{t.needFailed}</Notice>}
      <Button label={t.askSkip} onPress={() => { live.current = false; mic.stop(); onClose(); }} style={{ minHeight: 56 }} />
    </View>
  );
}

/** Calls when it reaches zero. Only a tap stops it. */
export function Countdown({ t, seconds, need, detail, heard, onCall, onStop }: Asking & { t: Strings; onCall: () => void; onStop: () => void }) {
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
          {need && <Text style={styles.sheetNeed}>{t.needLabel} {needText({ need, needDetail: detail }, t)}</Text>}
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
  options: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  option: { flexGrow: 1, flexBasis: 130, minHeight: 64 },
  veil: { flex: 1, backgroundColor: "rgba(7,30,38,0.72)", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { width: "100%", maxWidth: 440, borderRadius: 18, backgroundColor: colors.card, padding: 20, gap: 14, alignItems: "center" },
  sheetTitle: { color: colors.danger, fontSize: 30, lineHeight: 38, fontWeight: "800", textAlign: "center", fontFamily: fonts.bold },
  sheetNeed: { color: colors.fg, fontSize: 20, lineHeight: 28, fontWeight: "700", textAlign: "center", fontFamily: fonts.bold },
  now: { width: "100%", minHeight: 80, borderRadius: 14, backgroundColor: colors.danger, flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "center" },
  nowText: { color: colors.onAccent, fontSize: 26, lineHeight: 34, fontWeight: "800", fontFamily: fonts.bold },
});
