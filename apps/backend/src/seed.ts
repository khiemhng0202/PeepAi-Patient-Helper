import type { PatientProfile } from "@peep/types";
import { defaultCalibration, recommendPattern } from "@peep/core";
import type { InMemoryRepository } from "./adapters/memory.ts";

// Three synthetic demo patients with different profiles (no real patient data).
function make(p: Omit<PatientProfile, "helpPatternId" | "cancelPatternId" | "calibration">): PatientProfile {
  const withCal: PatientProfile = {
    ...p,
    calibration: defaultCalibration(0),
    helpPatternId: "",
    cancelPatternId: "",
  };
  const s = recommendPattern(withCal, undefined, 0);
  withCal.helpPatternId = s.helpPatternId;
  withCal.cancelPatternId = s.cancelPatternId;
  return withCal;
}

export const DEMO_PATIENTS: PatientProfile[] = [
  make({
    id: "p-ward-204",
    displayName: "Nguyễn Thị A",
    dependencyLevel: "high",
    locationType: "ward",
    conditions: ["stroke"],
    involuntaryJawActivity: false,
    jawControl: "normal",
    fatigue: "normal",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [{ name: "Con trai", phone: "090xxxxxxx" }],
    location: { ward: "3", room: "204" },
  }),
  make({
    id: "p-home-brux",
    displayName: "Trần Văn B",
    dependencyLevel: "standard",
    locationType: "home",
    conditions: ["ALS", "bruxism"],
    involuntaryJawActivity: true,
    jawControl: "normal",
    fatigue: "high",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [{ name: "Vợ", phone: "091xxxxxxx" }],
    location: { address: "Quận 3, TP.HCM" },
  }),
  make({
    id: "p-ward-211",
    displayName: "Lê Thị C",
    dependencyLevel: "standard",
    locationType: "ward",
    conditions: ["post-surgery"],
    involuntaryJawActivity: false,
    jawControl: "low",
    fatigue: "normal",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [],
    location: { ward: "3", room: "211" },
  }),
];

export function seed(repo: InMemoryRepository): void {
  for (const p of DEMO_PATIENTS) repo.addPatient(p);
}
