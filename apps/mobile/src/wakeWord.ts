// Recognises one short phrase ("PEEP ơi") in the voice of the person who recorded it.
// Plain code, no model and no network: each word is turned into a small table of numbers
// and compared with three recordings of the same person. It learns the person's own way of
// saying it, so unclear speech is fine as long as it sounds alike each time.

/** One 10 ms step of sound: its strength in 24 pitch bands, plus its loudness in dB. */
interface Frame {
  e: Float64Array;
  db: number;
}
/** A recorded phrase. Numbers only; the sound cannot be played back from it. */
export type Template = number[][];
/** One stretch of sound. `cut(n)` gives its first n steps as a template. */
export interface Phrase {
  frames: number;
  cut: (n: number) => Template;
}
export interface WakeModel {
  templates: Template[];
  /** How far a new sound may be from the recordings. */
  limit: number;
}

const DIMS = 12;
const MELS = 24;
const STEP_S = 0.01;
const WINDOW_S = 0.025;
const MIN_FRAMES = 25;
/** Longer than this is talk or television, not a call. */
const MAX_FRAMES = 350;
/** This much quiet ends a phrase. */
const GAP_FRAMES = 25;

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const unmel = (m: number) => 700 * (10 ** (m / 2595) - 1);

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(a * k);
      const wi = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + len / 2;
        const xr = re[j]! * wr - im[j]! * wi;
        const xi = re[j]! * wi + im[j]! * wr;
        re[j] = re[i]! - xr;
        im[j] = im[i]! - xi;
        re[i] = re[i]! + xr;
        im[i] = im[i]! + xi;
      }
    }
  }
}

function analyser(rate: number) {
  const win = Math.round(rate * WINDOW_S);
  const size = 2 ** Math.ceil(Math.log2(win));
  const top = Math.min(7600, rate / 2);
  const edges = Array.from({ length: MELS + 2 }, (_, i) => (unmel(mel(80) + ((mel(top) - mel(80)) * i) / (MELS + 1)) * size) / rate);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  return (x: Float32Array, at: number): Frame => {
    re.fill(0);
    im.fill(0);
    let sum = 0;
    for (let i = 0; i < win; i++) {
      const v = x[at + i]!;
      sum += v * v;
      re[i] = (v - 0.97 * (i ? x[at + i - 1]! : v)) * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (win - 1)));
    }
    fft(re, im);
    const e = new Float64Array(MELS);
    for (let m = 0; m < MELS; m++) {
      const [lo, mid, hi] = [edges[m]!, edges[m + 1]!, edges[m + 2]!];
      let band = 0;
      for (let k = Math.ceil(lo); k <= hi; k++) {
        const w = k <= mid ? (k - lo) / (mid - lo) : (hi - k) / (hi - mid);
        band += w * (re[k]! * re[k]! + im[k]! * im[k]!);
      }
      e[m] = band;
    }
    return { e, db: 20 * Math.log10(Math.sqrt(sum / win) + 1e-7) };
  };
}

/** Take the room's own noise out of each band, then turn the bands into 12 numbers. */
function cepstra(frames: Frame[], noise: Float64Array): number[][] {
  const clean = frames.map((f) => f.e.map((v, m) => Math.max(0, v - 1.5 * noise[m]!)));
  let peak = 1e-9;
  for (const e of clean) for (const v of e) if (v > peak) peak = v;
  // Everything far below the loudest band counts as silence, so quiet and noisy rooms look alike.
  const low = peak * FLOOR;
  return clean.map((e) => {
    const logs = e.map((v) => Math.log(v + low));
    return Array.from({ length: DIMS }, (_, i) => {
      const k = i + 1;
      let sum = 0;
      for (let m = 0; m < MELS; m++) sum += logs[m]! * Math.cos((Math.PI * k * (m + 0.5)) / MELS);
      return sum * (1 + 6 * Math.sin((Math.PI * k) / DIMS)) * 0.05;
    });
  });
}
const FLOOR = 0.02;

/** Remove the average, which carries the microphone and the room, and add how the sound moves. */
function shape(input: Frame[], noise: Float64Array): Template {
  const frames = cepstra(input, noise);
  const mean = new Array<number>(DIMS).fill(0);
  for (const f of frames) for (let d = 0; d < DIMS; d++) mean[d]! += f[d]! / frames.length;
  const base = frames.map((f) => f.map((v, d) => v - mean[d]!));
  return base.map((b, i) => {
    const p = base[Math.max(0, i - 2)]!;
    const n = base[Math.min(base.length - 1, i + 2)]!;
    return [...b, ...n.map((v, d) => (v - p[d]!) * 0.8)].map((v) => Math.round(v * 1000) / 1000);
  });
}

/** How different two phrases are, allowing one to be said faster than the other. */
export function distance(a: Template, b: Template): number {
  if (a.length > b.length * 1.8 || b.length > a.length * 1.8) return Infinity;
  const n = b.length;
  let prev = new Float64Array(n + 1).fill(Infinity);
  prev[0] = 0;
  const band = Math.max(12, Math.abs(a.length - n) + 8, Math.round(n * 0.25));
  for (let i = 1; i <= a.length; i++) {
    const cur = new Float64Array(n + 1).fill(Infinity);
    const mid = (i * n) / a.length;
    for (let j = Math.max(1, Math.floor(mid - band)); j <= Math.min(n, Math.ceil(mid + band)); j++) {
      let s = 0;
      const x = a[i - 1]!;
      const y = b[j - 1]!;
      for (let d = 0; d < x.length; d++) s += (x[d]! - y[d]!) ** 2;
      cur[j] = Math.min(prev[j - 1]! + 2 * Math.sqrt(s), prev[j]! + Math.sqrt(s), cur[j - 1]! + Math.sqrt(s));
    }
    prev = cur;
  }
  return prev[n]! / (a.length + n);
}

/** Cuts a stream of sound into phrases: each stretch of sound with quiet around it. */
export function phraseCutter(rate: number, onPhrase: (p: Phrase) => void) {
  const step = Math.round(rate * STEP_S);
  const win = Math.round(rate * WINDOW_S);
  const frame = analyser(rate);
  let rest = new Float32Array(0);
  let floor: number[] = [];
  let recent: Frame[] = [];
  let run: Frame[] = [];
  let quiet = 0;
  const noise = new Float64Array(MELS);
  let tooLong = false;
  let level = NaN;
  const reset = () => ((run = []), (quiet = 0), (tooLong = false), (recent = []), (rest = new Float32Array(0)));
  return {
    reset,
    push(x: Float32Array) {
      const buf = new Float32Array(rest.length + x.length);
      buf.set(rest);
      buf.set(x, rest.length);
      let at = 0;
      for (; at + win <= buf.length; at += step) {
        const f = frame(buf, at);
        floor.push(f.db);
        if (floor.length > 600) floor = floor.slice(-500);
        if (floor.length < 20) continue;
        // The room's own level: the quiet fifth of the last few seconds.
        const base = floor.length % 10 === 0 || !Number.isFinite(level) ? (level = [...floor].sort((p, q) => p - q)[Math.floor(floor.length * 0.2)]!) : level;
        const loud = f.db > Math.max(base + 9, -55);
        if (run.length === 0) {
          // Learn the room between phrases.
          if (!loud) for (let m = 0; m < MELS; m++) noise[m] = noise[m]! ? noise[m]! * 0.95 + f.e[m]! * 0.05 : f.e[m]!;
          recent = [...recent.slice(-4), f];
          if (loud) (run = [...recent]), (quiet = 0);
          continue;
        }
        run.push(f);
        quiet = loud ? 0 : quiet + 1;
        if (run.length > MAX_FRAMES + GAP_FRAMES) tooLong = true;
        if (tooLong) run = run.slice(-1);
        if (quiet >= GAP_FRAMES) {
          const said = run.slice(0, run.length - GAP_FRAMES + 3);
          if (!tooLong && said.length >= MIN_FRAMES) {
            const room = noise.slice();
            onPhrase({ frames: said.length, cut: (n) => shape(said.slice(0, n), room) });
          };
          run = [];
          recent = [];
          tooLong = false;
        }
      }
      rest = buf.slice(at);
    },
  };
}

/** Build a model from three recordings, or null when they do not sound alike. */
export function learn(templates: Template[]): WakeModel | null {
  const d: number[] = [];
  templates.forEach((a, i) => templates.slice(i + 1).forEach((b) => d.push(distance(a, b))));
  if (templates.length < 3 || Math.max(...d) > TOO_DIFFERENT) return null;
  const mean = d.reduce((x, y) => x + y, 0) / d.length;
  // A person who says it less evenly gets a little more room.
  return { templates, limit: Math.min(1.3, Math.max(1.2, mean * 1.5)) };
}
/** For the beginning of a longer sentence, whatever the person: a longer sound has more chances to match by accident. */
const STRICT = 1.2;
/** Recordings further apart than this are not the same phrase. */
const TOO_DIFFERENT = 1.6;

/** Distance to the recordings: the average of the two closest, so one odd recording cannot decide alone. */
export function closeness(m: WakeModel, t: Template): number {
  const d = m.templates.map((x) => distance(x, t)).sort((a, b) => a - b);
  return (d[0]! + d[1]!) / 2;
}

/**
 * Was the phrase said? "more" means words followed in the same breath ("PEEP ơi cứu tôi"):
 * only the beginning is compared then.
 */
export function heard(models: WakeModel[], p: Phrase): "no" | "yes" | "more" {
  for (const m of models) {
    if (p.frames <= 200 && closeness(m, p.cut(p.frames)) <= m.limit) return "yes";
    const usual = m.templates.reduce((x, t) => x + t.length, 0) / m.templates.length;
    for (const k of [0.55, 0.65, 0.75, 0.85, 1]) {
      const n = Math.round(usual * k);
      if (p.frames > usual * 1.3 && closeness(m, p.cut(n)) <= STRICT) return "more";
    }
  }
  return "no";
}
