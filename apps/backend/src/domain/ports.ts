import type { Alert, AuditLogEntry, PatientProfile, Role, SensorHealth } from "@peep/types";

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
  saveAlert(a: Alert): void;
  getAlert(id: string): Alert | undefined;
  getOpenAlertForPatient(patientId: string): Alert | undefined;
  listAlerts(): Alert[];
  appendAudit(e: AuditLogEntry): void;
  listAudit(): AuditLogEntry[];
}

// ---- outbound notifications ----
export type AlertEventType =
  | "alert_created"
  | "alert_updated"
  | "alert_escalated"
  | "alert_cancelled"
  | "alert_acknowledged"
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
