import { Platform } from "react-native";
import { cryDetector } from "./voiceIntent";
import { phraseCutter, wakeListener, type Phrase, type WakeModel } from "./wakeWord";

// The browser's microphone and voice. Everything here is optional: on a phone or browser
// without it the functions report "unavailable" and the buttons stay the way to call.
// The native app has no speech library yet, so voice runs in the web version only.

/* eslint-disable @typescript-eslint/no-explicit-any */
const w: any = Platform.OS === "web" && typeof window !== "undefined" ? window : null;
const Recognition: any = w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null;

export const canListen = !!Recognition;
export const canHearCries = !!(w?.navigator?.mediaDevices?.getUserMedia && (w.AudioContext ?? w.webkitAudioContext));

export type VoiceProblem = "denied" | "silent" | "offline" | "failed";

let speaking = false;

let inUse = false;
const watchers = new Set<(v: boolean) => void>();
export const micInUse = () => inUse;
/** Told when a sentence starts or stops being listened to. */
export function onMicInUse(fn: (v: boolean) => void): () => void {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}
function setInUse(v: boolean) {
  inUse = v;
  watchers.forEach((f) => f(v));
}

/** Listen to one sentence. Resolves with the engine's guesses, best first; rejects with a VoiceProblem. */
export function listenOnce(lang: string, onPartial?: (text: string) => void): { done: Promise<string[]>; stop: () => void } {
  stopSaying(); // never hear our own voice
  setInUse(true);
  let rec: any = null;
  let stopped = false;
  const done = (async () => {
    if (!Recognition) throw "failed" as VoiceProblem;
    let local = false;
    try {
      local = (await Recognition.available?.({ langs: [lang], processLocally: true })) === "available";
    } catch {
      /* older browsers cannot say */
    }
    if (stopped) return [];
    return new Promise<string[]>((resolve, reject) => {
      rec = new Recognition();
      rec.lang = lang;
      rec.interimResults = true;
      rec.maxAlternatives = 4;
      // Keep the sound on this device whenever the browser is able to.
      if (local) rec.processLocally = true;
      let heard: string[] = [];
      let problem: VoiceProblem | null = null;
      const timer = setTimeout(() => rec.stop(), 10_000);
      rec.onresult = (e: any) => {
        const r = e.results[e.results.length - 1];
        heard = Array.from({ length: r.length }, (_, i) => String(r[i].transcript).trim());
        onPartial?.(heard[0] ?? "");
        if (r.isFinal) rec.stop();
      };
      rec.onerror = (e: any) => {
        problem = e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture" ? "denied" : e.error === "network" ? "offline" : e.error === "no-speech" ? "silent" : "failed";
      };
      rec.onend = () => {
        clearTimeout(timer);
        if (heard.length > 0) resolve(heard);
        else if (stopped) resolve([]);
        else reject(problem ?? "silent");
      };
      try {
        rec.start();
      } catch {
        clearTimeout(timer);
        reject("failed" as VoiceProblem);
      }
    });
  })().finally(() => setInUse(false));
  return {
    done,
    stop: () => {
      stopped = true;
      try {
        rec?.stop();
      } catch {
        /* already stopped */
      }
    },
  };
}

function voiceFor(lang: string): any {
  const base = lang.slice(0, 2).toLowerCase();
  return w?.speechSynthesis?.getVoices().find((v: any) => v.lang.toLowerCase().startsWith(base)) ?? null;
}

export const canSpeak = (lang: string): boolean => !!voiceFor(lang);

/** Call `fn` when the browser has loaded its voices. Returns an unsubscribe function. */
export function onVoices(fn: () => void): () => void {
  const s = w?.speechSynthesis;
  if (!s?.addEventListener) return () => {};
  s.addEventListener("voiceschanged", fn);
  return () => s.removeEventListener("voiceschanged", fn);
}

export const isSpeaking = () => speaking;

/**
 * Say a sentence with the voice on this device. Silent when it has none for the language.
 * Resolves when the sentence is over, or cut off, so that listening can start after it.
 */
export function say(text: string, lang: string): Promise<void> {
  const voice = voiceFor(lang);
  // Nothing to hear: leave a moment to read the text on the screen.
  if (!voice || !text) return new Promise((r) => setTimeout(r, text ? 1500 : 0));
  return new Promise((resolve) => {
    const u = new w.SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.95;
    u.onstart = () => (speaking = true);
    // Some browsers never report the end of a sentence.
    const guard = setTimeout(() => u.onend(), 4000 + text.length * 120);
    u.onend = u.onerror = () => {
      clearTimeout(guard);
      if (spoken === u) speaking = false;
      resolve();
    };
    spoken = u;
    w.speechSynthesis.cancel();
    w.speechSynthesis.speak(u);
  });
}
let spoken: any = null;

export function stopSaying(): void {
  speaking = false;
  w?.speechSynthesis?.cancel();
}

let ctx: any = null;
const audio = () => (ctx ??= new (w.AudioContext ?? w.webkitAudioContext)());

let chimeUntil = 0;
/** Two falling tones, twice. Loud enough to notice, not a siren. */
export const chime = () => play([880, 660, 880, 660], 0.3);
/** Rising and longer: trouble breathing or chest pain. Told apart from chime() without looking. */
export const chimeDanger = () => play([880, 1175, 1568, 880, 1175, 1568, 880, 1175, 1568], 0.35);
/** One short rising pair: "I am listening". */
export const ding = () => play([660, 990], 0.18);

function play(notes: number[], loudness: number): void {
  if (!w) return;
  try {
    const c = audio();
    void c.resume?.();
    notes.forEach((hz, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      const at = c.currentTime + i * 0.2;
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(loudness, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
      o.connect(g).connect(c.destination);
      o.start(at);
      o.stop(at + 0.2);
    });
    chimeUntil = Date.now() + notes.length * 200 + 400;
  } catch {
    /* no audio on this device */
  }
}

/** How far the microphone rises above the quietest moment, in dB. Nothing is kept. */
export async function micLevels(ms: number): Promise<number | "denied"> {
  let low = Infinity;
  let high = -Infinity;
  let stop: () => void;
  try {
    stop = await openEars({ models: [], cries: false, onLevel: (db) => ((low = Math.min(low, db)), (high = Math.max(high, db))) });
  } catch {
    return "denied";
  }
  await new Promise((r) => setTimeout(r, ms));
  stop();
  return high > low ? high - low : 0;
}

/** Battery of this phone; null when the browser does not tell. */
export async function batteryPct(): Promise<{ level: number; charging: boolean } | null> {
  try {
    const b = await w.navigator.getBattery();
    return { level: Math.round(b.level * 100), charging: !!b.charging };
  } catch {
    return null;
  }
}

export interface EarOptions {
  models: WakeModel[];
  cries: boolean;
  onWake?: (more: boolean) => void;
  onCries?: (n: number) => void;
  onCry?: () => void;
  onPhrase?: (p: Phrase) => void;
  /** Loudness of the microphone, in dB. */
  onLevel?: (db: number) => void;
  /** false: the browser waits for a touch before it lets the page listen. */
  onState?: (running: boolean) => void;
  onLost?: () => void;
}

/**
 * Keep the microphone open for "PEEP ơi" and for three cries. Everything is worked out on
 * this device; nothing is recorded, stored or sent.
 */
export async function openEars(o: EarOptions): Promise<() => void> {
  let stream: any;
  try {
    stream = await w.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, autoGainControl: false, noiseSuppression: false } });
  } catch {
    throw "denied" as VoiceProblem;
  }
  const c = new (w.AudioContext ?? w.webkitAudioContext)();
  const cry = cryDetector();
  let shown = 0;
  const listen = wakeListener(o.models);
  const cutter = phraseCutter(c.sampleRate, (p) => {
    o.onPhrase?.(p);
    if (o.models.length === 0) return;
    const h = listen(p, Date.now());
    if (h !== "no") o.onWake?.(h === "more");
  });
  // A ScriptProcessor keeps running when the tab is in the background; timers there do not.
  const node = c.createScriptProcessor(2048, 1, 1);
  node.onaudioprocess = (e: any) => {
    // Skip our own chime and voice.
    if (speaking || Date.now() < chimeUntil) return cry.reset(), cutter.reset();
    const x: Float32Array = e.inputBuffer.getChannelData(0);
    if (o.models.length > 0 || o.onPhrase) cutter.push(x);
    if (!o.cries && !o.onLevel) return;
    let sum = 0;
    for (const v of x) sum += v * v;
    const db = 20 * Math.log10(Math.sqrt(sum / x.length) + 1e-7);
    o.onLevel?.(db);
    if (!o.cries) return;
    const r = cry.push(Date.now(), db);
    if (r.cries !== shown) o.onCries?.((shown = r.cries));
    if (r.call) o.onCry?.();
  };
  c.createMediaStreamSource(stream).connect(node);
  node.connect(c.destination); // silent: nothing is written to the output
  const tell = () => o.onState?.(c.state === "running");
  c.addEventListener("statechange", tell);
  const wake = () => void c.resume();
  w.addEventListener("pointerdown", wake);
  void c.resume().catch(() => {});
  setTimeout(tell, 600);
  // Keep the screen on while listening: a sleeping phone hears nothing.
  let lock: any = null;
  let closed = false;
  const keepAwake = async () => {
    try {
      if (w.document.visibilityState !== "visible") return;
      const l = await w.navigator.wakeLock?.request("screen");
      if (closed) void l?.release?.();
      else lock = l;
    } catch {
      /* not supported */
    }
  };
  void keepAwake();
  w.document.addEventListener("visibilitychange", keepAwake);
  const stop = () => {
    if (closed) return;
    closed = true;
    node.onaudioprocess = null;
    c.removeEventListener("statechange", tell);
    w.removeEventListener("pointerdown", wake);
    w.document.removeEventListener("visibilitychange", keepAwake);
    void lock?.release?.();
    stream.getTracks().forEach((t: any) => t.stop());
    void c.close();
  };
  stream.getAudioTracks()[0]?.addEventListener("ended", () => {
    stop();
    o.onLost?.();
  });
  return stop;
}

/** Small settings remembered on this device. */
export function loadJson<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(w?.localStorage.getItem(`peep.${key}`) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}
export function saveJson(key: string, value: unknown): void {
  try {
    w?.localStorage.setItem(`peep.${key}`, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}

/** A yes/no choice remembered on this device. */
export function loadFlag(key: string, fallback: boolean): boolean {
  try {
    const v = w?.localStorage.getItem(`peep.${key}`);
    return v == null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}
export function saveFlag(key: string, value: boolean): void {
  try {
    w?.localStorage.setItem(`peep.${key}`, value ? "1" : "0");
  } catch {
    /* private mode */
  }
}
