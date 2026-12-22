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
    careCategory: "rehab",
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
    careCategory: "coma_disability",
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
    careCategory: "rehab",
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
  make({
    id: "p-icu-301",
    displayName: "Phạm Văn D",
    careCategory: "rehab",
    dependencyLevel: "high",
    locationType: "ward",
    conditions: ["intubated", "post-surgery"],
    involuntaryJawActivity: false,
    jawControl: "normal",
    fatigue: "normal",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [{ name: "Con gái", phone: "092xxxxxxx" }],
    location: { ward: "Hồi sức", room: "301" },
  }),
  make({
    id: "p-home-eld",
    displayName: "Võ Thị E",
    careCategory: "coma_disability",
    dependencyLevel: "high",
    locationType: "home",
    conditions: ["liệt nửa người"],
    involuntaryJawActivity: false,
    jawControl: "normal",
    fatigue: "normal",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [{ name: "Cháu", phone: "093xxxxxxx" }],
    location: { address: "Quận 7, TP.HCM" },
  }),
  make({
    id: "p-ward-208",
    displayName: "Đặng Văn F",
    careCategory: "rehab",
    dependencyLevel: "standard",
    locationType: "ward",
    conditions: ["chấn thương tủy sống"],
    involuntaryJawActivity: false,
    jawControl: "normal",
    fatigue: "normal",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [{ name: "Anh trai", phone: "094xxxxxxx" }],
    location: { ward: "2", room: "208" },
  }),
  make({
    id: "p-home-frail",
    displayName: "Bùi Thị G",
    careCategory: "coma_disability",
    dependencyLevel: "standard",
    locationType: "home",
    conditions: ["cao tuổi", "suy nhược"],
    involuntaryJawActivity: false,
    jawControl: "normal",
    fatigue: "high",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [{ name: "Con trai", phone: "095xxxxxxx" }],
    location: { address: "Gò Vấp, TP.HCM" },
  }),
  make({
    id: "p-ward-215",
    displayName: "Hoàng Văn H",
    careCategory: "coma_disability",
    dependencyLevel: "high",
    locationType: "ward",
    conditions: ["động kinh"],
    involuntaryJawActivity: true,
    jawControl: "normal",
    fatigue: "normal",
    hospitalId: "h-1",
    caregiverIds: ["u-care1"],
    emergencyContacts: [{ name: "Vợ", phone: "096xxxxxxx" }],
    location: { ward: "Thần kinh", room: "215" },
  }),
];

export function seed(repo: InMemoryRepository): void {
  for (const p of DEMO_PATIENTS) repo.addPatient(p);
  // Demo patient device: the pat1 login reaches only p-ward-204.
  repo.linkPatientUser("u-pat1", "p-ward-204");
}
