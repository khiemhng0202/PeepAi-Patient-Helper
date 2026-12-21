import type { Calibration, CuePattern, DetectorConfig, SensorSample } from "@peep/types";

export interface DetectedEvent {
  kind: "bite" | "hold";
  startT: number;
  endT: number;
  durationMs: number;
  peak: number;
}

export interface PatternMatch {
  matched: boolean;
  patternId: string;
  at?: number; // completion time
  events?: DetectedEvent[];
}

/** A plausible default calibration (resting ~0.05, deliberate bite ~0.9). */
export function defaultCalibration(now = Date.now()): Calibration {
  const restingLevel = 0.05;
  const bitePeak = 0.9;
  const amplitudeThreshold = restingLevel + 0.6 * (bitePeak - restingLevel); // ~0.56
  return {
    restingLevel,
    bitePeak,
    amplitudeThreshold,
    releaseThreshold: amplitudeThreshold * 0.6,
    minEventMs: 80,
    holdMinMs: 600,
    recordedAt: now,
  };
}

export function deriveConfig(cal: Calibration, smoothWindow = 3): DetectorConfig {
  return {
    amplitudeThreshold: cal.amplitudeThreshold,
    releaseThreshold: cal.releaseThreshold,
    minEventMs: cal.minEventMs,
    holdMinMs: cal.holdMinMs,
    smoothWindow,
  };
}

function smooth(samples: SensorSample[], window: number): number[] {
  if (window <= 1) return samples.map((s) => s.v);
  const out: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - window + 1); j <= i; j++) {
      sum += samples[j]!.v;
      n++;
    }
    out.push(sum / n);
  }
  return out;
}

/** Pure: samples -> discrete bite/hold events, using amplitude hysteresis. */
export function extractEvents(samples: SensorSample[], cfg: DetectorConfig): DetectedEvent[] {
  if (samples.length === 0) return [];
  const v = smooth(samples, cfg.smoothWindow);
  const events: DetectedEvent[] = [];

  let active = false;
  let startT = 0;
  let peak = 0;

  const close = (endT: number) => {
    const durationMs = endT - startT;
    if (durationMs >= cfg.minEventMs) {
      events.push({
        kind: durationMs >= cfg.holdMinMs ? "hold" : "bite",
        startT,
        endT,
        durationMs,
        peak,
      });
    }
  };

  for (let i = 0; i < samples.length; i++) {
    const val = v[i]!;
    const t = samples[i]!.t;
    if (!active && val >= cfg.amplitudeThreshold) {
      active = true;
      startT = t;
      peak = val;
    } else if (active) {
      if (val > peak) peak = val;
      if (val < cfg.releaseThreshold) {
        close(t);
        active = false;
      }
    }
  }
  if (active) close(samples[samples.length - 1]!.t);
  return events;
}

function eventMatchesElement(ev: DetectedEvent, el: CuePattern["elements"][number]): boolean {
  if (el.kind === "bite") return ev.kind === "bite";
  return ev.kind === "hold" && ev.durationMs >= el.minHoldMs;
}

/** Pure: does `pattern` complete within `events`, starting at index `s`? */
function matchAt(events: DetectedEvent[], pattern: CuePattern, s: number): DetectedEvent[] | null {
  const k = pattern.elements.length;
  if (s + k > events.length) return null;
  const picked: DetectedEvent[] = [];
  for (let j = 0; j < k; j++) {
    const ev = events[s + j]!;
    if (!eventMatchesElement(ev, pattern.elements[j]!)) return null;
    if (j > 0) {
      const gap = ev.startT - events[s + j - 1]!.endT;
      if (gap < pattern.minGapMs || gap > pattern.maxGapMs) return null;
    }
    picked.push(ev);
  }
  const span = picked[k - 1]!.endT - picked[0]!.startT;
  if (span > pattern.completeWithinMs) return null;
  return picked;
}

/** First match of a pattern in a sequence of events. */
export function matchPattern(events: DetectedEvent[], pattern: CuePattern): PatternMatch {
  for (let s = 0; s <= events.length - pattern.elements.length; s++) {
    const picked = matchAt(events, pattern, s);
    if (picked) {
      return { matched: true, patternId: pattern.id, at: picked[picked.length - 1]!.endT, events: picked };
    }
  }
  return { matched: false, patternId: pattern.id };
}

/** All non-overlapping matches (used for false-alarm counting). */
export function matchAll(events: DetectedEvent[], pattern: CuePattern): PatternMatch[] {
  const matches: PatternMatch[] = [];
  let s = 0;
  while (s <= events.length - pattern.elements.length) {
    const picked = matchAt(events, pattern, s);
    if (picked) {
      matches.push({ matched: true, patternId: pattern.id, at: picked[picked.length - 1]!.endT, events: picked });
      s += pattern.elements.length; // skip past the consumed events
    } else {
      s++;
    }
  }
  return matches;
}

export interface DetectResult {
  events: DetectedEvent[];
  help: PatternMatch;
  cancel: PatternMatch;
}

/** Run detection for a patient's HELP and cancel patterns over a sample buffer. */
export function detect(
  samples: SensorSample[],
  cfg: DetectorConfig,
  help: CuePattern,
  cancel: CuePattern,
): DetectResult {
  const events = extractEvents(samples, cfg);
  return { events, help: matchPattern(events, help), cancel: matchPattern(events, cancel) };
}
