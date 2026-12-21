import { test } from "node:test";
import assert from "node:assert/strict";
import type { PatientProfile, PatternApproval } from "@peep/types";
import { defaultCalibration } from "./detector.ts";
import { getPreset, patternsOverlap } from "./presets.ts";
import { canGoLive, recommendPattern, scoreFalseAlarmsPerHour } from "./recommender.ts";

function profile(over: Partial<PatientProfile> = {}): PatientProfile {
  return {
    id: "p1",
    displayName: "Test Patient",
    dependencyLevel: "standard",
    locationType: "ward",
    conditions: [],
    involuntaryJawActivity: false,
    jawControl: "normal",
    fatigue: "normal",
    hospitalId: "h1",
    caregiverIds: ["c1"],
    emergencyContacts: [],
    location: { ward: "3", room: "204" },
    helpPatternId: "",
    cancelPatternId: "",
    calibration: defaultCalibration(0),
    ...over,
  };
}

test("preset overlap: long_clench never overlaps bite patterns; double/bite-pause-bite do", () => {
  assert.equal(patternsOverlap(getPreset("double_bite"), getPreset("long_clench")), false);
  assert.equal(patternsOverlap(getPreset("triple_bite"), getPreset("long_clench")), false);
  assert.equal(patternsOverlap(getPreset("double_bite"), getPreset("bite_pause_bite")), true);
});

test("standard patient gets a fast double bite with a distinct cancel", () => {
  const s = recommendPattern(profile(), undefined, 0);
  assert.equal(s.helpPatternId, "double_bite");
  assert.equal(s.cancelPatternId, "long_clench");
  assert.equal(s.overlapsCancel, false);
  assert.equal(s.recallsHelp, true);
  assert.equal(s.engine, "VNPT AI");
});

test("bruxism patient gets bite-pause-bite, and it lowers the false-alarm rate", () => {
  const s = recommendPattern(profile({ involuntaryJawActivity: true }), undefined, 0);
  assert.equal(s.helpPatternId, "bite_pause_bite");
  assert.equal(s.cancelPatternId, "long_clench");
  assert.ok(s.reason.vi.includes("cắn") || s.reason.vi.length > 0);

  const cal = defaultCalibration(0);
  const dbRate = scoreFalseAlarmsPerHour(getPreset("double_bite"), cal);
  const bpbRate = scoreFalseAlarmsPerHour(getPreset("bite_pause_bite"), cal);
  assert.ok(bpbRate < dbRate, "recommended pattern reduces false alarms for this patient");
  assert.equal(s.falseAlarmPerHour, bpbRate);
});

test("low jaw control also routes to the more forgiving bite-pause-bite", () => {
  assert.equal(recommendPattern(profile({ jawControl: "low" }), undefined, 0).helpPatternId, "bite_pause_bite");
});

function approval(over: Partial<PatternApproval> = {}): PatternApproval {
  return {
    patternSuggestionId: "s1",
    patientId: "p1",
    helpPatternId: "double_bite",
    cancelPatternId: "long_clench",
    approvedByUserId: "u1",
    approvedByRole: "nurse",
    approvedAt: 0,
    override: false,
    ...over,
  };
}

test("go-live gate: needs a clinician approval", () => {
  const s = recommendPattern(profile(), undefined, 0);
  assert.equal(canGoLive(s, null, 1).ok, false);
  assert.equal(canGoLive(s, approval({ approvedByRole: "family_caregiver" }), 1).ok, false);
  assert.equal(canGoLive(s, approval({ approvedByRole: "nurse" }), 1).ok, true);
  assert.equal(canGoLive(s, approval({ approvedByRole: "doctor" }), 1).ok, true);
});

test("go-live gate: false-alarm rate above ceiling needs a logged override", () => {
  const s = recommendPattern(profile(), undefined, 0);
  // Force a suggestion whose rate exceeds a zero ceiling.
  const noisy = { ...s, falseAlarmPerHour: 5 };
  assert.equal(canGoLive(noisy, approval(), 0).ok, false);
  assert.equal(canGoLive(noisy, approval({ override: true, overrideReason: "pilot" }), 0).ok, true);
});
