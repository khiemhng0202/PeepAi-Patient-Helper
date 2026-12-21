import type { CuePattern } from "@peep/types";

// Default preset library. Timings are defaults and tracked in OPEN_QUESTIONS.md.
export const PRESETS: Record<string, CuePattern> = {
  double_bite: {
    id: "double_bite",
    name: "double bite",
    label: { vi: "Cắn hai lần", en: "Double bite" },
    elements: [{ kind: "bite" }, { kind: "bite" }],
    minGapMs: 0,
    maxGapMs: 1200,
    completeWithinMs: 1500,
  },
  triple_bite: {
    id: "triple_bite",
    name: "triple bite",
    label: { vi: "Cắn ba lần", en: "Triple bite" },
    elements: [{ kind: "bite" }, { kind: "bite" }, { kind: "bite" }],
    minGapMs: 0,
    maxGapMs: 1000,
    completeWithinMs: 2500,
  },
  long_clench: {
    id: "long_clench",
    name: "long clench",
    label: { vi: "Nghiến giữ lâu", en: "Long clench" },
    elements: [{ kind: "hold", minHoldMs: 1500 }],
    minGapMs: 0,
    maxGapMs: 0,
    completeWithinMs: 2500,
  },
  bite_pause_bite: {
    id: "bite_pause_bite",
    name: "bite, pause, bite",
    label: { vi: "Cắn – dừng – cắn", en: "Bite, pause, bite" },
    elements: [{ kind: "bite" }, { kind: "bite" }],
    minGapMs: 700, // deliberate pause rules out fast involuntary rhythms
    maxGapMs: 2000,
    completeWithinMs: 3000,
  },
};

export function getPreset(id: string): CuePattern {
  const p = PRESETS[id];
  if (!p) throw new Error(`unknown preset: ${id}`);
  return p;
}

function kindsKey(p: CuePattern): string {
  return p.elements.map((e) => e.kind).join(",");
}

function rangesIntersect(a: [number, number], b: [number, number]): boolean {
  return a[0] <= b[1] && b[0] <= a[1];
}

/**
 * Two patterns overlap (are confusable) when they have the same ordered
 * element kinds and their inter-event gap ranges intersect. A HELP pattern must
 * never overlap the patient's cancel pattern.
 */
export function patternsOverlap(a: CuePattern, b: CuePattern): boolean {
  if (kindsKey(a) !== kindsKey(b)) return false;
  return rangesIntersect([a.minGapMs, a.maxGapMs], [b.minGapMs, b.maxGapMs]);
}
