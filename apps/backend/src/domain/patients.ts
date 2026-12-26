import type { CareCategory, DependencyLevel, Fatigue, JawControl, LocationType, PatientProfile } from "@peep/types";
import { defaultCalibration, deriveConfig, detect, generateDeliberate, generateScenario, getPreset, recommendPattern } from "@peep/core";
import type { Repository } from "./ports.ts";

export const PAIR_CODE_TTL_MS = 10 * 60_000;

export interface NewPatientBody {
  displayName?: string;
  careCategory?: CareCategory;
  dependencyLevel?: DependencyLevel;
  locationType?: LocationType;
  conditions?: string[];
  involuntaryJawActivity?: boolean;
  jawControl?: JawControl;
  fatigue?: Fatigue;
  location?: { ward?: string; room?: string; address?: string };
  emergencyContacts?: { name: string; phone: string }[];
}

/** One place both /patients and /caregiver/patients build a patient and run the recommender. */
export function createPatient(repo: Repository, b: NewPatientBody, caregiverIds: string[]): PatientProfile {
  const patient: PatientProfile = {
    id: `p-${crypto.randomUUID().slice(0, 8)}`,
    displayName: (b.displayName ?? "").trim(),
    careCategory: b.careCategory ?? "rehab",
    dependencyLevel: b.dependencyLevel ?? "standard",
    locationType: b.locationType ?? "ward",
    conditions: b.conditions ?? [],
    involuntaryJawActivity: b.involuntaryJawActivity ?? false,
    jawControl: b.jawControl ?? "normal",
    fatigue: b.fatigue ?? "normal",
    hospitalId: "h-1",
    caregiverIds,
    emergencyContacts: b.emergencyContacts ?? [],
    location: b.location ?? {},
    helpPatternId: "",
    cancelPatternId: "",
    calibration: defaultCalibration(),
  };
  const s = recommendPattern(patient);
  patient.helpPatternId = s.helpPatternId;
  patient.cancelPatternId = s.cancelPatternId;
  repo.addPatient(patient);
  return patient;
}

/** The jaw trace for one patient: flat when calm, their own gesture while calling or when teaching. */
export function patientSignal(patient: PatientProfile, calling: boolean, view?: "live" | "pattern") {
  const help = getPreset(patient.helpPatternId);
  const samples = view === "pattern" || calling ? generateDeliberate(help) : generateScenario("idle", { durationMs: 6000 });
  const cfg = deriveConfig(patient.calibration);
  const res = detect(samples, cfg, help, getPreset(patient.cancelPatternId));
  return {
    patientId: patient.id,
    helpPatternId: patient.helpPatternId,
    sampleRateHz: 100,
    durationMs: samples.length ? samples[samples.length - 1]!.t : 0,
    amplitudeThreshold: cfg.amplitudeThreshold,
    releaseThreshold: cfg.releaseThreshold,
    samples,
    events: res.events,
    help: res.help,
    calling,
  };
}
