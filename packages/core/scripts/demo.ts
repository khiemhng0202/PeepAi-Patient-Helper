// M1 demo: run simulated scenarios through the detector and show the recommender.
// Run from the repo root: `pnpm demo`
import {
  defaultCalibration,
  deriveConfig,
  detect,
  extractEvents,
  getPreset,
  matchAll,
  NORMAL_SCENARIOS,
  recommendPattern,
  SCENARIOS,
  generateScenario,
  type ScenarioName,
} from "../src/index.ts";
import type { PatientProfile } from "@peep/types";

const cal = defaultCalibration(0);
const cfg = deriveConfig(cal);
const help = getPreset("double_bite");
const cancel = getPreset("long_clench");

console.log("PEEP M1 demo — simulated sensor -> detector\n");
console.log("HELP pattern:   double bite");
console.log("cancel pattern: long clench\n");

for (const scenario of SCENARIOS) {
  const samples = generateScenario(scenario as ScenarioName);
  if (samples.length === 0) {
    console.log(`  ${scenario.padEnd(14)} no samples (disconnect -> device-health alert)`);
    continue;
  }
  const res = detect(samples, cfg, help, cancel);
  const flag = res.help.matched ? "HELP DETECTED" : "";
  console.log(`  ${scenario.padEnd(14)} events=${String(res.events.length).padStart(2)}  help=${res.help.matched}  ${flag}`);
}

// False alarms per hour for the default double-bite patient (excluding bruxism).
let totalMs = 0;
let matches = 0;
for (const s of NORMAL_SCENARIOS.filter((x) => x !== "bruxism")) {
  const samples = generateScenario(s);
  totalMs += samples[samples.length - 1]!.t - samples[0]!.t;
  matches += matchAll(extractEvents(samples, cfg), help).length;
}
console.log(`\nfalse alarms/hour (double bite, non-bruxism activity): ${(matches / (totalMs / 3_600_000)).toFixed(1)}`);

// Recommender for a patient who grinds their teeth at night.
const bruxismPatient: PatientProfile = {
  id: "demo-brux",
  displayName: "Demo (bruxism)",
  dependencyLevel: "standard",
  locationType: "home",
  conditions: ["bruxism"],
  involuntaryJawActivity: true,
  jawControl: "normal",
  fatigue: "normal",
  hospitalId: "h1",
  caregiverIds: ["c1"],
  emergencyContacts: [],
  location: { address: "demo" },
  helpPatternId: "",
  cancelPatternId: "",
  calibration: cal,
};
const s = recommendPattern(bruxismPatient, undefined, 0);
console.log("\nrecommendation for a bruxism patient:");
console.log(`  help=${s.helpPatternId}  cancel=${s.cancelPatternId}  falseAlarms/hr=${s.falseAlarmPerHour.toFixed(1)}  recall=${s.recallsHelp}  overlapsCancel=${s.overlapsCancel}`);
console.log(`  reason (vi): ${s.reason.vi}`);
