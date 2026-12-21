import type { CuePattern, SensorSample } from "@peep/types";
import { mulberry32 } from "./rng.ts";

// Normal (non-emergency) activity plus deliberate gestures and failure modes.
export const SCENARIOS = [
  "idle",
  "chewing",
  "talking",
  "swallowing",
  "coughing",
  "bruxism",
  "double_bite",
  "triple_bite",
  "noise",
  "disconnect",
] as const;
export type ScenarioName = (typeof SCENARIOS)[number];

/** Scenarios that represent ordinary activity, used to score false alarms. */
export const NORMAL_SCENARIOS: ScenarioName[] = [
  "idle",
  "chewing",
  "talking",
  "swallowing",
  "coughing",
  "bruxism",
  "noise",
];

const RESTING = 0.05;

export interface GenOptions {
  durationMs?: number;
  sampleRateHz?: number;
  seed?: number;
  startT?: number;
}

interface Pulse {
  at: number; // center time, ms from start
  amp: number;
  widthMs: number; // full width; raised-cosine shape
}

// Raised-cosine bump: smooth, zero outside [at - w/2, at + w/2].
function pulseValue(t: number, p: Pulse): number {
  const half = p.widthMs / 2;
  const d = Math.abs(t - p.at);
  if (d >= half) return 0;
  return p.amp * 0.5 * (1 + Math.cos((Math.PI * d) / half));
}

// Flat-top plateau (a sustained clench): full amp across [at, at+durMs].
function plateauValue(t: number, at: number, durMs: number, amp: number): number {
  const ramp = 60; // ms ramp in/out so edges are not instantaneous
  if (t < at - ramp || t > at + durMs + ramp) return 0;
  if (t < at) return amp * (1 - (at - t) / ramp);
  if (t > at + durMs) return amp * (1 - (t - (at + durMs)) / ramp);
  return amp;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function build(
  durationMs: number,
  sampleRateHz: number,
  startT: number,
  noiseAmp: number,
  rng: () => number,
  valueAt: (t: number) => number,
): SensorSample[] {
  const dt = 1000 / sampleRateHz;
  const out: SensorSample[] = [];
  for (let t = 0; t <= durationMs; t += dt) {
    const noise = (rng() * 2 - 1) * noiseAmp;
    out.push({ t: startT + t, v: clamp01(RESTING + valueAt(t) + noise) });
  }
  return out;
}

/**
 * Deterministic synthetic signal for one scenario.
 * `disconnect` returns no samples (handled by the sensor-health path, not detection).
 */
export function generateScenario(scenario: ScenarioName, opts: GenOptions = {}): SensorSample[] {
  const sampleRateHz = opts.sampleRateHz ?? 100;
  const startT = opts.startT ?? 0;
  const rng = mulberry32(opts.seed ?? 1);

  switch (scenario) {
    case "idle":
      return build(opts.durationMs ?? 10000, sampleRateHz, startT, 0.02, rng, () => 0);

    case "chewing": {
      // Rhythmic moderate peaks (~1.2 Hz), below a deliberate-bite threshold.
      const pulses: Pulse[] = [];
      for (let at = 800; at < (opts.durationMs ?? 10000); at += 830) {
        pulses.push({ at, amp: 0.4, widthMs: 250 });
      }
      return build(opts.durationMs ?? 10000, sampleRateHz, startT, 0.03, rng, (t) =>
        pulses.reduce((s, p) => s + pulseValue(t, p), 0),
      );
    }

    case "talking": {
      // Many small fast fluctuations.
      const dur = opts.durationMs ?? 10000;
      const pulses: Pulse[] = [];
      for (let at = 200; at < dur; at += 200) {
        pulses.push({ at, amp: 0.1 + rng() * 0.08, widthMs: 120 });
      }
      return build(dur, sampleRateHz, startT, 0.04, rng, (t) =>
        pulses.reduce((s, p) => s + pulseValue(t, p), 0),
      );
    }

    case "swallowing": {
      const dur = opts.durationMs ?? 12000;
      const pulses: Pulse[] = [];
      for (let at = 2000; at < dur; at += 4000) pulses.push({ at, amp: 0.35, widthMs: 400 });
      return build(dur, sampleRateHz, startT, 0.02, rng, (t) =>
        pulses.reduce((s, p) => s + pulseValue(t, p), 0),
      );
    }

    case "coughing": {
      // Sharp but very brief spikes: above amplitude but too short to pass minEventMs.
      const dur = opts.durationMs ?? 12000;
      const pulses: Pulse[] = [];
      for (let at = 3000; at < dur; at += 3000) pulses.push({ at, amp: 0.95, widthMs: 40 });
      return build(dur, sampleRateHz, startT, 0.02, rng, (t) =>
        pulses.reduce((s, p) => s + pulseValue(t, p), 0),
      );
    }

    case "bruxism": {
      // Fast rhythmic grinding (~2.5 Hz) that crosses threshold with no deliberate pause.
      const dur = opts.durationMs ?? 10000;
      const pulses: Pulse[] = [];
      for (let at = 500; at < dur; at += 400) pulses.push({ at, amp: 0.75, widthMs: 220 });
      return build(dur, sampleRateHz, startT, 0.03, rng, (t) =>
        pulses.reduce((s, p) => s + pulseValue(t, p), 0),
      );
    }

    case "double_bite": {
      const pulses: Pulse[] = [
        { at: 2000, amp: 0.9, widthMs: 220 },
        { at: 2500, amp: 0.9, widthMs: 220 },
      ];
      return build(opts.durationMs ?? 5000, sampleRateHz, startT, 0.02, rng, (t) =>
        pulses.reduce((s, p) => s + pulseValue(t, p), 0),
      );
    }

    case "triple_bite": {
      const pulses: Pulse[] = [
        { at: 2000, amp: 0.9, widthMs: 220 },
        { at: 2400, amp: 0.9, widthMs: 220 },
        { at: 2800, amp: 0.9, widthMs: 220 },
      ];
      return build(opts.durationMs ?? 5000, sampleRateHz, startT, 0.02, rng, (t) =>
        pulses.reduce((s, p) => s + pulseValue(t, p), 0),
      );
    }

    case "noise":
      // Structureless signal that mostly stays under the bite threshold.
      return build(opts.durationMs ?? 10000, sampleRateHz, startT, 0.3, rng, () => 0.25);

    case "disconnect":
      return [];
  }
}

/**
 * Synthesize a clean, deliberate gesture of a given pattern so recall can be
 * tested for any preset. Bites become sharp pulses; holds become plateaus.
 */
export function generateDeliberate(pattern: CuePattern, opts: GenOptions = {}): SensorSample[] {
  const sampleRateHz = opts.sampleRateHz ?? 100;
  const startT = opts.startT ?? 0;
  const rng = mulberry32(opts.seed ?? 7);

  // Place elements with a gap comfortably inside [minGapMs, maxGapMs].
  const gap = Math.min(pattern.maxGapMs - 100, Math.max(pattern.minGapMs + 150, (pattern.minGapMs + pattern.maxGapMs) / 2));
  const lead = 1000;

  type Seg = { kind: "bite" } | { kind: "hold"; durMs: number };
  const segs: { at: number; seg: Seg }[] = [];
  let cursor = lead;
  for (const el of pattern.elements) {
    if (el.kind === "bite") {
      segs.push({ at: cursor, seg: { kind: "bite" } });
      cursor += 220 + gap; // bite width + gap to next element
    } else {
      const durMs = el.minHoldMs + 300;
      segs.push({ at: cursor, seg: { kind: "hold", durMs } });
      cursor += durMs + gap;
    }
  }
  const durationMs = opts.durationMs ?? cursor + 1000;

  return build(durationMs, sampleRateHz, startT, 0.02, rng, (t) =>
    segs.reduce((s, { at, seg }) => {
      if (seg.kind === "bite") return s + pulseValue(t, { at, amp: 0.9, widthMs: 220 });
      return s + plateauValue(t, at, seg.durMs, 0.9);
    }, 0),
  );
}
