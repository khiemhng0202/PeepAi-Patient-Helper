import type {
  Calibration,
  CuePattern,
  PatientProfile,
  PatternApproval,
  PatternSuggestion,
} from "@peep/types";
import { deriveConfig, extractEvents, matchAll, matchPattern } from "./detector.ts";
import { getPreset, patternsOverlap, PRESETS } from "./presets.ts";
import {
  generateDeliberate,
  generateScenario,
  NORMAL_SCENARIOS,
  type ScenarioName,
} from "./scenarios.ts";

// The AI engine behind pattern recommendation. v1 is rule-based behind this
// name; the real VNPT AI model drops in through PatternExplainer when provided.
export const AI_ENGINE = "VNPT AI";

export interface PatternExplainer {
  explain(input: { profile: PatientProfile; helpId: string; cancelId: string; rule: string }): {
    vi: string;
    en: string;
  };
}

// Rule-based default. The interface is swappable for an LLM explainer later.
export const ruleExplainer: PatternExplainer = {
  explain({ rule }) {
    switch (rule) {
      case "involuntary":
        return {
          vi: "Bệnh nhân có cử động hàm không chủ ý (nghiến răng/co giật), nên chọn cắn–dừng–cắn để tránh báo động giả.",
          en: "Patient has involuntary jaw movement, so bite-pause-bite is used to avoid false alarms.",
        };
      case "low_control":
        return {
          vi: "Khả năng kiểm soát hàm thấp hoặc dễ mệt, nên chọn cắn–dừng–cắn với dung sai thời gian rộng hơn.",
          en: "Low jaw control or high fatigue, so bite-pause-bite with wider timing tolerance is used.",
        };
      default:
        return {
          vi: "Bệnh nhân kiểm soát hàm tốt, nên chọn cắn hai lần cho nhanh và dễ thực hiện.",
          en: "Good jaw control, so a fast double bite is used.",
        };
    }
  },
};

/** Count HELP matches across normal activity and express as false alarms per hour. */
export function scoreFalseAlarmsPerHour(
  help: CuePattern,
  cal: Calibration,
  scenarios: ScenarioName[] = NORMAL_SCENARIOS,
): number {
  const cfg = deriveConfig(cal);
  let matches = 0;
  let totalMs = 0;
  for (const scenario of scenarios) {
    const samples = generateScenario(scenario);
    if (samples.length === 0) continue;
    totalMs += samples[samples.length - 1]!.t - samples[0]!.t;
    matches += matchAll(extractEvents(samples, cfg), help).length;
  }
  if (totalMs === 0) return 0;
  return matches / (totalMs / 3_600_000);
}

/** Does the detector recall a deliberate gesture of this HELP pattern? */
export function recallsHelp(help: CuePattern, cal: Calibration): boolean {
  const cfg = deriveConfig(cal);
  const samples = generateDeliberate(help);
  return matchPattern(extractEvents(samples, cfg), help).matched;
}

/**
 * Choose a HELP + cancel pattern from the patient profile and calibration.
 * Cancel is always a structurally different gesture (long clench), so it can
 * never overlap a bite-based HELP pattern. The suggestion is scored on the
 * simulator and must be approved by a clinician before going live.
 */
export function recommendPattern(
  profile: PatientProfile,
  explainer: PatternExplainer = ruleExplainer,
  now = Date.now(),
): PatternSuggestion {
  let helpId: string;
  let rule: string;
  if (profile.involuntaryJawActivity) {
    helpId = "bite_pause_bite";
    rule = "involuntary";
  } else if (profile.jawControl === "low" || profile.fatigue === "high") {
    helpId = "bite_pause_bite";
    rule = "low_control";
  } else {
    helpId = "double_bite";
    rule = "standard";
  }
  const cancelId = "long_clench"; // a hold: never confusable with bite patterns

  const help = getPreset(helpId);
  const cancel = getPreset(cancelId);
  const overlapsCancel = patternsOverlap(help, cancel);

  // Bruxism grinding is only part of "normal activity" for a flagged patient, so
  // it is only counted against patients who have involuntary jaw movement.
  const scenarios: ScenarioName[] = profile.involuntaryJawActivity
    ? NORMAL_SCENARIOS
    : NORMAL_SCENARIOS.filter((s) => s !== "bruxism");

  return {
    patientId: profile.id,
    helpPatternId: helpId,
    cancelPatternId: cancelId,
    reason: explainer.explain({ profile, helpId, cancelId, rule }),
    engine: AI_ENGINE,
    falseAlarmPerHour: scoreFalseAlarmsPerHour(help, profile.calibration, scenarios),
    recallsHelp: recallsHelp(help, profile.calibration),
    overlapsCancel,
    generatedAt: now,
  };
}

export interface GoLiveDecision {
  ok: boolean;
  reason?: string;
}

/**
 * A suggestion can go live only when a clinician (nurse/doctor) has approved it,
 * it recalls the HELP gesture, it does not overlap the cancel pattern, and its
 * false-alarm rate is within the ceiling (or a logged clinician override exists).
 */
export function canGoLive(
  suggestion: PatternSuggestion,
  approval: PatternApproval | null,
  maxFalseAlarmPerHour: number,
): GoLiveDecision {
  if (!approval) return { ok: false, reason: "no approval" };
  if (approval.approvedByRole !== "nurse" && approval.approvedByRole !== "doctor") {
    return { ok: false, reason: "approver is not a clinician" };
  }
  if (!suggestion.recallsHelp) return { ok: false, reason: "help pattern not detected in a deliberate gesture" };
  if (suggestion.overlapsCancel) return { ok: false, reason: "help pattern overlaps cancel pattern" };
  if (suggestion.falseAlarmPerHour > maxFalseAlarmPerHour && !approval.override) {
    return { ok: false, reason: "false-alarm rate above ceiling without clinician override" };
  }
  return { ok: true };
}

export { PRESETS };
