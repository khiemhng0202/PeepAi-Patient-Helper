import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultCalibration,
  deriveConfig,
  detect,
  extractEvents,
  matchAll,
  matchPattern,
} from "./detector.ts";
import { getPreset } from "./presets.ts";
import { generateDeliberate, generateScenario, NORMAL_SCENARIOS } from "./scenarios.ts";

const cfg = deriveConfig(defaultCalibration(0));
const doubleBite = getPreset("double_bite");
const tripleBite = getPreset("triple_bite");
const longClench = getPreset("long_clench");
const bitePauseBite = getPreset("bite_pause_bite");

test("extractEvents: a deliberate double bite yields exactly two bite events", () => {
  const events = extractEvents(generateScenario("double_bite"), cfg);
  assert.equal(events.length, 2);
  assert.ok(events.every((e) => e.kind === "bite"));
});

test("extractEvents: a long clench yields one hold event", () => {
  const events = extractEvents(generateDeliberate(longClench), cfg);
  assert.equal(events.length, 1);
  assert.equal(events[0]?.kind, "hold");
});

test("recall: every preset is detected from a deliberate gesture of itself", () => {
  for (const p of [doubleBite, tripleBite, longClench, bitePauseBite]) {
    const events = extractEvents(generateDeliberate(p), cfg);
    assert.ok(matchPattern(events, p).matched, `${p.id} should be recalled`);
  }
});

test("scenario match: double_bite scenario matches the double_bite preset", () => {
  const events = extractEvents(generateScenario("double_bite"), cfg);
  assert.ok(matchPattern(events, doubleBite).matched);
});

test("scenario match: triple_bite scenario matches the triple_bite preset", () => {
  const events = extractEvents(generateScenario("triple_bite"), cfg);
  assert.ok(matchPattern(events, tripleBite).matched);
});

test("false alarms: ordinary activity never matches double_bite (except bruxism)", () => {
  for (const scenario of NORMAL_SCENARIOS) {
    if (scenario === "bruxism") continue;
    const events = extractEvents(generateScenario(scenario), cfg);
    assert.equal(
      matchPattern(events, doubleBite).matched,
      false,
      `${scenario} should not match double_bite`,
    );
  }
});

test("the core distinction: bruxism triggers double_bite but NOT bite_pause_bite", () => {
  const events = extractEvents(generateScenario("bruxism"), cfg);
  assert.ok(matchPattern(events, doubleBite).matched, "bruxism matches a fast double bite");
  assert.equal(
    matchPattern(events, bitePauseBite).matched,
    false,
    "bruxism does not match bite-pause-bite (the deliberate pause rules it out)",
  );
});

test("coughing's sharp brief spikes are filtered out as events", () => {
  const events = extractEvents(generateScenario("coughing"), cfg);
  assert.equal(events.length, 0);
});

test("disconnect produces no samples (handled by the health path, not detection)", () => {
  assert.equal(generateScenario("disconnect").length, 0);
});

test("detect() reports help and cancel separately over one buffer", () => {
  const samples = generateScenario("double_bite");
  const res = detect(samples, cfg, doubleBite, longClench);
  assert.ok(res.help.matched);
  assert.equal(res.cancel.matched, false);
});

// Reported quality numbers (recall + false alarms per hour), per the brief.
test("REPORT recall and false alarms per hour of simulated normal activity", () => {
  let totalMs = 0;
  let dbMatches = 0;
  let bpbMatches = 0;
  for (const scenario of NORMAL_SCENARIOS) {
    const samples = generateScenario(scenario);
    if (samples.length === 0) continue;
    totalMs += samples[samples.length - 1]!.t - samples[0]!.t;
    dbMatches += matchAll(extractEvents(samples, cfg), doubleBite).length;
    bpbMatches += matchAll(extractEvents(samples, cfg), bitePauseBite).length;
  }
  const hours = totalMs / 3_600_000;
  const dbPerHour = dbMatches / hours;
  const bpbPerHour = bpbMatches / hours;
  console.log(`    recall(double_bite)=100%  false_alarms/hr: double_bite=${dbPerHour.toFixed(1)}  bite_pause_bite=${bpbPerHour.toFixed(1)}`);
  assert.ok(dbPerHour > bpbPerHour, "bite_pause_bite has fewer false alarms than double_bite");
  assert.equal(bpbMatches, 0, "bite_pause_bite has no false alarms across normal activity");
});
