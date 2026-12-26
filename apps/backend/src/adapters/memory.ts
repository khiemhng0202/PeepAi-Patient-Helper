import type { Alert, AuditLogEntry, PatientProfile, Role, SensorHealth } from "@peep/types";
import type { AlertEvent, Clock, Hub, Notifier, Repository, Scheduler } from "../domain/ports.ts";
import type { Account } from "../users.ts";

export class InMemoryRepository implements Repository {
  private patients = new Map<string, PatientProfile>();
  private alerts = new Map<string, Alert>();
  private audit: AuditLogEntry[] = [];
  private accounts = new Map<string, Account>(); // userId -> account
  private phoneIndex = new Map<string, string>(); // phone -> userId
  private patientLinks = new Map<string, string>(); // patient userId -> patientId
  private pairCodes = new Map<string, { patientId: string; expiresAt: number }>();
  private sensorHealth = new Map<string, SensorHealth>();

  addPatient(p: PatientProfile): void {
    this.patients.set(p.id, p);
  }
  getPatient(id: string): PatientProfile | undefined {
    return this.patients.get(id);
  }
  listPatients(): PatientProfile[] {
    return [...this.patients.values()];
  }
  saveAlert(a: Alert): void {
    this.alerts.set(a.id, { ...a });
  }
  getAlert(id: string): Alert | undefined {
    const a = this.alerts.get(id);
    return a ? { ...a } : undefined;
  }
  getOpenAlertForPatient(patientId: string): Alert | undefined {
    for (const a of this.alerts.values()) {
      const open = a.status !== "resolved" && a.status !== "cancelled";
      if (a.patientId === patientId && open) return a; // live reference so callers can mutate + save
    }
    return undefined;
  }
  listAlerts(): Alert[] {
    return [...this.alerts.values()].map((a) => ({ ...a }));
  }
  appendAudit(e: AuditLogEntry): void {
    this.audit.push(e);
  }
  listAudit(): AuditLogEntry[] {
    return [...this.audit];
  }

  caregiverPatients(userId: string): PatientProfile[] {
    return [...this.patients.values()].filter((p) => p.caregiverIds.includes(userId));
  }
  mostRecentAlertForPatient(patientId: string): Alert | undefined {
    const a = [...this.alerts.values()].filter((x) => x.patientId === patientId).sort((x, y) => y.createdAt - x.createdAt)[0];
    return a ? { ...a } : undefined;
  }
  addAccount(a: Account): void {
    this.accounts.set(a.userId, a);
    if (a.phone) this.phoneIndex.set(a.phone, a.userId);
  }
  getAccountById(userId: string): Account | undefined {
    return this.accounts.get(userId);
  }
  getAccountByPhone(phone: string): Account | undefined {
    const id = this.phoneIndex.get(phone);
    return id ? this.accounts.get(id) : undefined;
  }
  patientIdForUser(userId: string): string | undefined {
    return this.patientLinks.get(userId);
  }
  linkPatientUser(userId: string, patientId: string): void {
    this.patientLinks.set(userId, patientId);
  }
  savePairCode(patientId: string, code: string, expiresAt: number): void {
    // A new code cancels any old one for this patient.
    for (const [c, v] of this.pairCodes) if (v.patientId === patientId) this.pairCodes.delete(c);
    this.pairCodes.set(code, { patientId, expiresAt });
  }
  redeemPairCode(code: string, now: number): string | undefined {
    const e = this.pairCodes.get(code);
    if (!e) return undefined;
    this.pairCodes.delete(code); // one-time, even if expired
    return now > e.expiresAt ? undefined : e.patientId;
  }
  saveSensorHealth(patientId: string, health: SensorHealth): void {
    this.sensorHealth.set(patientId, health);
  }
  getSensorHealth(patientId: string): SensorHealth | undefined {
    return this.sensorHealth.get(patientId);
  }
}

/** Records every notification so tests can assert who was alerted. */
export class RecordingNotifier implements Notifier {
  sent: { role: Role; patientId: string; event: AlertEvent }[] = [];
  notify(role: Role, patientId: string, event: AlertEvent): void {
    this.sent.push({ role, patientId, event });
  }
  rolesFor(patientId: string): Role[] {
    return this.sent.filter((s) => s.patientId === patientId).map((s) => s.role);
  }
}

export class RecordingHub implements Hub {
  events: AlertEvent[] = [];
  broadcast(event: AlertEvent): void {
    this.events.push(event);
  }
}

/** Virtual time for tests: advance() moves the clock and fires due timers. */
export class ManualClock implements Clock, Scheduler {
  private t: number;
  private timers: { at: number; fn: () => void; cancelled: boolean }[] = [];
  constructor(start = 0) {
    this.t = start;
  }
  now(): number {
    return this.t;
  }
  after(ms: number, fn: () => void): () => void {
    const timer = { at: this.t + ms, fn, cancelled: false };
    this.timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  }
  advance(ms: number): void {
    const target = this.t + ms;
    // Fire timers in due order, allowing for timers scheduled during firing.
    for (;;) {
      const due = this.timers
        .filter((x) => !x.cancelled && x.at <= target)
        .sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = target;
  }
}

export const realClock: Clock = { now: () => Date.now() };

export const realScheduler: Scheduler = {
  after(ms, fn) {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
};
