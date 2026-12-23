import type { Alert, AuditLogEntry, PatientProfile, Role, SensorHealth } from "@peep/types";
import type { Account } from "../auth.ts";

// ---- time (injectable so escalation timeouts are testable without waiting) ----
export interface Clock {
  now(): number;
}

export interface Scheduler {
  /** Run `fn` after `ms`. Returns a cancel function. */
  after(ms: number, fn: () => void): () => void;
}

// ---- storage ----
export interface Repository {
  getPatient(id: string): PatientProfile | undefined;
  listPatients(): PatientProfile[];
  addPatient(p: PatientProfile): void;
  caregiverPatients(userId: string): PatientProfile[];
  saveAlert(a: Alert): void;
  getAlert(id: string): Alert | undefined;
  getOpenAlertForPatient(patientId: string): Alert | undefined;
  mostRecentAlertForPatient(patientId: string): Alert | undefined;
  listAlerts(): Alert[];
  appendAudit(e: AuditLogEntry): void;
  listAudit(): AuditLogEntry[];

  // accounts & pairing (v1 in-memory; lost on restart until Postgres lands)
  addAccount(a: Account): void;
  getAccountById(userId: string): Account | undefined;
  getAccountByPhone(phone: string): Account | undefined;
  patientIdForUser(userId: string): string | undefined;
  linkPatientUser(userId: string, patientId: string): void;
  savePairCode(patientId: string, code: string, expiresAt: number): void;
  redeemPairCode(code: string, now: number): string | undefined;
  saveSensorHealth(patientId: string, health: SensorHealth): void;
  getSensorHealth(patientId: string): SensorHealth | undefined;
}

// ---- outbound notifications ----
export type AlertEventType =
  | "alert_created"
  | "alert_updated"
  | "alert_escalated"
  | "alert_cancelled"
  | "alert_acknowledged"
  | "alert_realerted"
  | "alert_arrived"
  | "alert_dispatched"
  | "alert_resolved"
  | "device_offline";

export interface AlertEvent {
  type: AlertEventType;
  at: number;
  patientId: string;
  alert?: Alert;
  health?: SensorHealth;
}

/** Push to the caregiver app (SMS is a mocked fallback inside the adapter). */
export interface Notifier {
  notify(role: Role, patientId: string, event: AlertEvent): void;
}

/** Real-time fan-out to the hospital dashboard (WebSocket in production). */
export interface Hub {
  broadcast(event: AlertEvent): void;
}
