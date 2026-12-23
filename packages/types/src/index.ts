// Shared domain types for PEEP. No enums (kept erasable so Node can run .ts directly).

// ---------- roles & identity ----------
export type Role = "patient" | "family_caregiver" | "nurse" | "doctor" | "dispatcher";

export interface User {
  id: string;
  role: Role;
  displayName: string;
  hospitalId?: string;
}

// ---------- sensor layer ----------
/** One timestamped sample. `v` is a normalised bite-force proxy in [0, 1]. */
export interface SensorSample {
  t: number; // epoch ms
  v: number; // 0..1
}

export interface SensorHealth {
  connected: boolean;
  batteryPct: number | null; // null when unknown (e.g. simulated)
  lastSampleT: number | null;
}

// ---------- cue patterns ----------
export type CueElement = { kind: "bite" } | { kind: "hold"; minHoldMs: number };

/**
 * A cue pattern as data (never hard-coded in the detector).
 * Timing is on inter-event gaps (release of one element to start of the next)
 * and a total completion window.
 */
export interface CuePattern {
  id: string;
  name: string;
  label: { vi: string; en: string };
  elements: CueElement[];
  minGapMs: number; // min gap between consecutive elements
  maxGapMs: number; // max gap between consecutive elements
  completeWithinMs: number; // whole pattern must finish within this span
}

// ---------- calibration & detector config ----------
export interface Calibration {
  restingLevel: number; // mean resting signal
  bitePeak: number; // mean peak of a deliberate bite
  amplitudeThreshold: number; // event starts above this
  releaseThreshold: number; // event ends below this (hysteresis)
  minEventMs: number; // ignore events shorter than this
  holdMinMs: number; // event >= this is classified "hold", else "bite"
  recordedAt: number;
}

export interface DetectorConfig {
  amplitudeThreshold: number;
  releaseThreshold: number;
  minEventMs: number;
  holdMinMs: number;
  smoothWindow: number; // moving-average window in samples
}

// ---------- patients ----------
export type LocationType = "ward" | "home";
export type DependencyLevel = "high" | "standard";
export type JawControl = "low" | "normal";
export type Fatigue = "high" | "normal";

/** Broad care group: patients recovering (rehab) vs persistent coma/disability. */
export type CareCategory = "rehab" | "coma_disability";

export interface PatientProfile {
  id: string;
  displayName: string; // synthetic only
  careCategory?: CareCategory;
  dependencyLevel: DependencyLevel;
  locationType: LocationType;
  conditions: string[];
  /** Involuntary jaw movement (bruxism, seizures, tremor). Input to pattern choice only; never a diagnosis. */
  involuntaryJawActivity: boolean;
  jawControl: JawControl;
  fatigue: Fatigue;
  hospitalId: string;
  caregiverIds: string[];
  emergencyContacts: { name: string; phone: string }[];
  location: { ward?: string; room?: string; address?: string };
  helpPatternId: string;
  cancelPatternId: string;
  calibration: Calibration;
}

// ---------- pattern recommendation & approval ----------
export interface PatternSuggestion {
  patientId: string;
  helpPatternId: string;
  cancelPatternId: string;
  reason: { vi: string; en: string };
  engine: string; // AI engine that produced the suggestion (v1: VNPT AI)
  falseAlarmPerHour: number; // scored on the simulator
  recallsHelp: boolean; // detects a deliberate gesture of the help pattern
  overlapsCancel: boolean; // must be false to go live
  generatedAt: number;
}

export interface PatternApproval {
  patternSuggestionId: string;
  patientId: string;
  helpPatternId: string;
  cancelPatternId: string;
  approvedByUserId: string;
  approvedByRole: Role;
  approvedAt: number;
  /** Logged clinician override when false-alarm rate is above the ceiling. */
  override: boolean;
  overrideReason?: string;
}

// ---------- alerts ----------
export type AlertStatus =
  | "created"
  | "delivered"
  | "acknowledged"
  | "dispatched"
  | "resolved"
  | "cancelled";

export type AlertOutcome = "real_emergency" | "false_alarm" | "test";
export const ALERT_OUTCOMES: readonly AlertOutcome[] = ["real_emergency", "false_alarm", "test"];

/**
 * What the patient says they need, picked after the HELP call (optional). The
 * list follows the items ICU and stroke patients use most on communication
 * boards: pain, breathing, thirst, position, toilet, temperature, fear.
 */
export type NeedId = "pain" | "breath" | "thirst" | "position" | "toilet" | "temperature" | "fear" | "other";
export const NEED_IDS: readonly NeedId[] = ["pain", "breath", "thirst", "position", "toilet", "temperature", "fear", "other"];

/** A second answer that makes the need clearer: where it hurts, too hot or too cold. A fixed list, never free text. */
export type NeedDetailId = "head" | "throat" | "chest" | "belly" | "back" | "limb" | "hot" | "cold" | "go" | "change" | "left" | "right" | "sit";
export const NEED_DETAILS: Partial<Record<NeedId, readonly NeedDetailId[]>> = {
  pain: ["head", "throat", "chest", "belly", "back", "limb"],
  temperature: ["hot", "cold"],
  toilet: ["go", "change"],
  position: ["left", "right", "sit"],
};

/** The patient's own words that put a call first: trouble breathing, or pain in the chest. A fixed rule, not a diagnosis. */
export const isDangerNeed = (a: { need?: NeedId; needDetail?: NeedDetailId }): boolean =>
  a.need === "breath" || (a.need === "pain" && a.needDetail === "chest");

export interface Alert {
  id: string;
  patientId: string;
  status: AlertStatus;
  repeatCount: number; // repeated HELP gestures while this alert is open
  createdAt: number;
  provisionalUntil: number; // retract window end; patient cancel before this flips to false_alarm
  escalatesAt?: number; // when an unacknowledged caregiver-first alert auto-escalates to the hospital; cleared once handled
  deliveredAt?: number;
  acknowledgedAt?: number;
  acknowledgedByUserId?: string;
  /** Someone answered but has not said "I am here" by this time: everyone is alerted again. */
  arriveBy?: number;
  /** Set while the call needs a person again; cleared when somebody answers it again or arrives. */
  realertAt?: number;
  realertReason?: "late" | "recalled";
  realertCount?: number;
  /** Last time somebody answered again after a re-alert. acknowledgedAt keeps the first answer. */
  renewedAt?: number;
  arrivedAt?: number;
  arrivedByUserId?: string;
  dispatchedAt?: number;
  resolvedAt?: number;
  outcome?: AlertOutcome;
  /** Latest need the patient picked for this call, if any. */
  need?: NeedId;
  needAt?: number;
  needDetail?: NeedDetailId;
  notified: Role[]; // who was alerted (caregiver first, hospital on escalation or immediately)
}

// ---------- audit ----------
export interface AuditLogEntry {
  id: string;
  actorUserId: string;
  action: string; // e.g. "view_patient", "approve_pattern", "resolve_alert"
  targetType: string;
  targetId: string;
  at: number;
  meta?: Record<string, unknown>;
}

// ---------- partner stubs (v1 mocked) ----------
export interface PartnerAuthAdapter {
  login(credentials: { username: string; password: string }): Promise<{ userId: string; token: string } | null>;
  hasActiveSubscription(userId: string): Promise<boolean>;
}

export interface HisAdapter {
  lookupPatient(patientId: string): Promise<{ id: string; record: Record<string, unknown> } | null>;
}
