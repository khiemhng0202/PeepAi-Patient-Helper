import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { Button, Icon, Notice } from "./ui";
import { ding, loadFlag, loadJson, micInUse, onMicInUse, openEars, saveFlag, saveJson } from "./voice";
import { enroll, heard, type Phrase, type WakeModel } from "./wakeWord";

// The part that listens all the time: for "PEEP ơi" and, on the patient's phone, for three
// cries. Both share one microphone and both work on this phone only. Sound goes to the
// browser's speech service only after "PEEP ơi", for one sentence.

// "2": recordings made for the first way of comparing do not fit this one.
const MODELS = "wake.models2";
const MAX_VOICES = 4;
const MAX_TAKES = 7;
/** 1.6 seconds of sound: more than the phrase alone. */
const TOO_LONG = 160;

export type EarState = "off" | "starting" | "on" | "tap" | "lost";

export interface Ears {
  state: EarState;
  wakeOn: boolean;
  voices: number;
  criesOn: boolean;
  cryCount: number;
  problem: string | null;
  toggleWake: () => void;
  toggleCries: () => void;
  addVoice: () => void;
  forget: () => void;
  /** Render once: the recording steps. */
  setup: React.ReactNode;
}

/** `role` keeps the switches of a shared phone apart. */
export function useEars(t: Strings, role: string, on: { wake: (more: boolean) => void; cry?: () => void }): Ears {
  const [models, setModels] = useState<WakeModel[]>(() => loadJson<WakeModel[]>(MODELS, []));
  const [wake, setWake] = useState(() => loadFlag(`wake.${role}`, false));
  const [cries, setCries] = useState(() => !!on.cry && loadFlag(`cries.${role}`, false));
  const [state, setState] = useState<EarState>("off");
  const [cryCount, setCryCount] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(micInUse());
  useEffect(() => onMicInUse(setBusy), []);
  const handlers = useRef(on);
  handlers.current = on;

  const wakeOn = wake && models.length > 0;
  // One user of the microphone at a time: step aside while a sentence is being heard.
  const wanted = (wakeOn || cries) && !busy && !recording;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    let stop: (() => void) | null = null;
    setState("starting");
    openEars({
      models: wakeOn ? models : [],
      cries,
      onWake: (more) => {
        ding();
        handlers.current.wake(more);
      },
      onCries: setCryCount,
      onCry: () => handlers.current.cry?.(),
      onState: (running) => live && setState(running ? "on" : "tap"),
      onLost: () => {
        if (!live) return;
        setState("lost");
        setProblem(t.earsLost);
      },
    }).then(
      (s) => (live ? (stop = s) : s()),
      () => {
        if (!live) return;
        setState("lost");
        setProblem(t.voiceDenied);
      },
    );
    return () => {
      live = false;
      stop?.();
      setCryCount(0);
      setState("off");
    };
  }, [wanted, wakeOn, cries, models, t]);

  const putWake = (v: boolean) => (setWake(v), saveFlag(`wake.${role}`, v), setProblem(null));
  return {
    state,
    wakeOn,
    voices: models.length,
    criesOn: cries,
    cryCount,
    problem,
    toggleWake: () => (models.length === 0 ? setRecording(true) : putWake(!wake)),
    toggleCries: () => {
      saveFlag(`cries.${role}`, !cries);
      setCries(!cries);
      setProblem(null);
    },
    addVoice: () => setRecording(true),
    forget: () => {
      setModels([]);
      saveJson(MODELS, []);
      putWake(false);
    },
    setup: recording ? (
      <Recorder
        t={t}
        onClose={() => setRecording(false)}
        onDone={(m) => {
          const next = [...models, m].slice(-MAX_VOICES);
          setModels(next);
          saveJson(MODELS, next);
          putWake(true);
          setRecording(false);
        }}
      />
    ) : null,
  };
}

/** Three takes that agree, then once more to prove it works. A bad take costs one repeat, not a restart. */
function Recorder({ t, onDone, onClose }: { t: Strings; onDone: (m: WakeModel) => void; onClose: () => void }) {
  const [takes, setTakes] = useState<Phrase[]>([]);
  const [model, setModel] = useState<WakeModel | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [passed, setPassed] = useState(false);
  const [level, setLevel] = useState(0);
  const lastSound = useRef(Date.now());
  const step = useRef<(p: Phrase) => void>(() => {});
  step.current = (p) => {
    if (passed) return;
    if (p.frames > TOO_LONG) return setNote(t.wakeTooLong);
    if (model && heard([model], p) === "yes") {
      ding();
      setPassed(true);
      setNote(null);
      return;
    }
    // A miss in the check is one more example of how this person says it.
    const next = [...takes, p].slice(-MAX_TAKES);
    const found = enroll(next);
    setTakes(next);
    if (found) setModel(found.model);
    setNote(model ? t.wakeTestMiss : !found && next.length >= 3 ? t.wakeUneven : null);
  };
  useEffect(() => {
    let live = true;
    let stop: (() => void) | null = null;
    openEars({
      models: [],
      cries: false,
      onPhrase: (p) => step.current(p),
      onLevel: (db) => {
        if (!live) return;
        const l = Math.max(0, Math.min(1, (db + 60) / 45));
        if (l > 0.25) lastSound.current = Date.now();
        setLevel(l);
        if (Date.now() - lastSound.current > 7000) {
          lastSound.current = Date.now();
          setNote(t.wakeQuiet);
        }
      },
      onState: (running) => live && !running && setNote(t.earsTap),
      onLost: () => live && setNote(t.voiceDenied),
    }).then(
      (s) => (live ? (stop = s) : s()),
      () => live && setNote(t.voiceDenied),
    );
    return () => {
      live = false;
      stop?.();
    };
  }, []);
  const done = model ? 3 : Math.min(2, takes.length);
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <View style={styles.veil}>
        <View style={styles.sheet}>
          <Icon name="mic" size={40} color={colors.accent} />
          <Text style={styles.title} accessibilityRole="header">{passed ? t.wakeReady : model ? t.wakeTest : t.wakeSay}</Text>
          <View style={styles.dots} accessibilityLabel={`${done}/3`}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={[styles.dot, i < done && styles.dotOn]}>{i < done && <Icon name="check" size={18} color={colors.onAccent} />}</View>
            ))}
          </View>
          <Text style={[shared.muted, { textAlign: "center" }]} accessibilityLiveRegion="polite">{passed ? t.wakeReadyHint : model ? t.wakeTestHint : t.wakeSayHint}</Text>
          {!passed && (
            <View style={styles.meter} accessibilityElementsHidden aria-hidden>
              <View style={[styles.meterOn, { width: `${Math.round(level * 100)}%` }]} />
            </View>
          )}
          {note && <Notice tone="warn" icon="alert">{note}</Notice>}
          {passed && <Button variant="primary" label={t.wakeUse} onPress={() => onDone(model!)} style={{ width: "100%", minHeight: 64 }} />}
          {model && !passed && <Button label={t.wakeAgain} onPress={() => (setModel(null), setTakes([]), setNote(null))} style={{ width: "100%", minHeight: 56 }} />}
          <Button label={t.wakeClose} onPress={onClose} style={{ width: "100%", minHeight: 56 }} />
        </View>
      </View>
    </Modal>
  );
}

function Switch({ title, hint, on, onPress }: { title: string; hint: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityLabel={title} accessibilityState={{ checked: on }} aria-checked={on} style={[styles.row, on && styles.rowOn]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={shared.muted}>{hint}</Text>
      </View>
      <View style={[styles.track, on && { backgroundColor: colors.accent }]}>
        <View style={[styles.knob, on && { alignSelf: "flex-end" }]} />
      </View>
    </Pressable>
  );
}

const live = (t: Strings, e: Ears, on: string) => (e.state === "tap" ? t.earsTap : e.state === "lost" ? t.earsOff : e.state === "on" ? on : t.earsPause);

export function EarsPanel({ t, ears, cry }: { t: Strings; ears: Ears; cry: boolean }) {
  return (
    <View style={{ width: "100%", gap: 10 }}>
      <Switch title={t.wakeTitle} hint={ears.wakeOn ? live(t, ears, t.wakeOn) : t.wakeHint} on={ears.wakeOn} onPress={ears.toggleWake} />
      {ears.wakeOn && (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button label={t.wakeAdd} onPress={ears.addVoice} style={{ flex: 1, minHeight: 56 }} />
          <Button label={t.wakeForget} onPress={ears.forget} style={{ flex: 1, minHeight: 56 }} />
        </View>
      )}
      {cry && <Switch title={t.cryTitle} hint={ears.criesOn ? (ears.cryCount > 0 ? t.cryCount.replace("{n}", String(ears.cryCount)) : live(t, ears, t.cryOn)) : t.cryHint} on={ears.criesOn} onPress={ears.toggleCries} />}
      {ears.problem && <Notice tone="danger" icon="alert">{ears.problem}</Notice>}
    </View>
  );
}

/** Always visible while the microphone is open, so nobody is listened to without knowing. */
export function EarsPill({ t, ears }: { t: Strings; ears: Ears }) {
  if (!ears.wakeOn && !ears.criesOn) return null;
  const bad = ears.state === "tap" || ears.state === "lost";
  return (
    <View style={[styles.pill, bad && { backgroundColor: colors.warnsoft }]} accessibilityLiveRegion="polite">
      <Icon name="mic" size={18} color={bad ? colors.warn : colors.accent} />
      <Text style={[styles.pillText, bad && { color: colors.warn }]}>{live(t, ears, ears.wakeOn ? t.pillWake : t.pillCry)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, borderRadius: 12, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.card, paddingHorizontal: 14, paddingVertical: 10 },
  rowOn: { borderColor: colors.accent, borderWidth: 2 },
  rowTitle: { color: colors.fg, fontSize: 18, lineHeight: 25, fontWeight: "700", fontFamily: fonts.bold },
  track: { width: 52, height: 30, borderRadius: 15, padding: 3, backgroundColor: colors.control, justifyContent: "center" },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.card },
  pill: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 36, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.card },
  pillText: { color: colors.accent, fontSize: 16, lineHeight: 22, fontWeight: "600", fontFamily: fonts.text },
  veil: { flex: 1, backgroundColor: "rgba(7,30,38,0.72)", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { width: "100%", maxWidth: 440, borderRadius: 18, backgroundColor: colors.card, padding: 20, gap: 14, alignItems: "center" },
  title: { color: colors.fg, fontSize: 26, lineHeight: 34, fontWeight: "800", textAlign: "center", fontFamily: fonts.bold },
  dots: { flexDirection: "row", gap: 12 },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  meter: { width: "100%", height: 12, borderRadius: 6, backgroundColor: colors.raised, overflow: "hidden" },
  meterOn: { height: 12, borderRadius: 6, backgroundColor: colors.ok },
  dotOn: { backgroundColor: colors.ok, borderColor: colors.ok },
});
