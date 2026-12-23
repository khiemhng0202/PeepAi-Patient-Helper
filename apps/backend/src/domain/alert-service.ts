import { isDangerNeed } from "@peep/types";
import type { Alert, AlertOutcome, NeedDetailId, NeedId, Role, SensorHealth } from "@peep/types";
import type { AlertEvent, Clock, Hub, Notifier, Repository, Scheduler } from "./ports.ts";

/** A request names an alert or patient that does not exist. The server answers 404. */
export class NotFoundError extends Error {}

const isClosed = (a: Alert) => a.status === "resolved" || a.status === "cancelled";

export interface AlertConfig {
  /** Retract window: patient can cancel a provisional alert within this (D7). */
  retractWindowMs: number;
  /** Caregiver-then-hospital escalation timeout for standard patients (D8). */
  escalationTimeoutMs: number;
  lowBatteryPct: number;
  /** After "on my way", how long until someone must have said "I am here". */
  arrivalTimeoutMs: number;
  /** The same, when the patient reported a dangerous need. */
  dangerArrivalMs: number;
  /** A patient pressing again and again does not ring everybody more often than this. */
  recallGapMs: number;
}

export const DEFAULT_CONFIG: AlertConfig = {
  retractWindowMs: 10_000,
  escalationTimeoutMs: 60_000,
  lowBatteryPct: 15,
  arrivalTimeoutMs: 180_000,
  dangerArrivalMs: 120_000,
  recallGapMs: 15_000,
};

interface Deps {
  repo: Repository;
  notifier: Notifier;
  hub: Hub;
  clock: Clock;
  scheduler: Scheduler;
  config?: AlertConfig;
}

export class AlertService {
  private repo: Repository;
  private notifier: Notifier;
  private hub: Hub;
  private clock: Clock;
  private scheduler: Scheduler;
  private config: AlertConfig;
  private escalations = new Map<string, () => void>();
  private arrivals = new Map<string, () => void>();

  constructor(d: Deps) {
    this.repo = d.repo;
    this.notifier = d.notifier;
    this.hub = d.hub;
    this.clock = d.clock;
    this.scheduler = d.scheduler;
    this.config = d.config ?? DEFAULT_CONFIG;
  }

  private emit(type: AlertEvent["type"], patientId: string, alert?: Alert, health?: SensorHealth): void {
    const event: AlertEvent = { type, at: this.clock.now(), patientId, alert, health };
    this.hub.broadcast(event);
  }

  private audit(actorUserId: string, action: string, targetId: string): void {
    this.repo.appendAudit({
      id: crypto.randomUUID(),
      actorUserId,
      action,
      targetType: "alert",
      targetId,
      at: this.clock.now(),
    });
  }

  /** A HELP pattern was recognised. Creates an alert, or coalesces a repeat (D9). */
  onHelpDetected(patientId: string): Alert {
    const open = this.repo.getOpenAlertForPatient(patientId);
    if (open) {
      open.repeatCount += 1;
      // Somebody answered before, yet the patient calls again: do not stay silent.
      const handled = open.acknowledgedAt != null || open.dispatchedAt != null;
      if (handled && (open.realertAt == null || this.clock.now() - open.realertAt >= this.config.recallGapMs)) {
        this.realert(open, "recalled");
        return open;
      }
      this.repo.saveAlert(open);
      this.emit("alert_updated", patientId, open);
      return open;
    }

    const patient = this.repo.getPatient(patientId);
    if (!patient) throw new NotFoundError(`unknown patient: ${patientId}`);
    const now = this.clock.now();

    const alert: Alert = {
      id: crypto.randomUUID(),
      patientId,
      status: "created",
      repeatCount: 0,
      createdAt: now,
      provisionalUntil: now + this.config.retractWindowMs,
      notified: [],
    };

    // Routing by dependency level (D8).
    if (patient.dependencyLevel === "high") {
      this.deliver(alert, ["family_caregiver", "dispatcher"]);
    } else {
      this.deliver(alert, ["family_caregiver"]);
      alert.escalatesAt = now + this.config.escalationTimeoutMs;
      const cancel = this.scheduler.after(this.config.escalationTimeoutMs, () => this.escalate(alert.id));
      this.escalations.set(alert.id, cancel);
    }

    this.repo.saveAlert(alert);
    this.audit("system", "create_alert", alert.id);
    this.emit("alert_created", patientId, alert);
    return alert;
  }

  private deliver(alert: Alert, roles: Role[]): void {
    alert.status = "delivered";
    alert.deliveredAt = this.clock.now();
    for (const role of roles) {
      if (!alert.notified.includes(role)) alert.notified.push(role);
      this.notifier.notify(role, alert.patientId, {
        type: "alert_created",
        at: this.clock.now(),
        patientId: alert.patientId,
        alert,
      });
    }
  }

  private escalate(alertId: string): void {
    const alert = this.repo.getAlert(alertId);
    if (!alert) return;
    if (alert.status === "acknowledged" || alert.status === "resolved" || alert.status === "cancelled") return;
    if (!alert.notified.includes("dispatcher")) alert.notified.push("dispatcher");
    alert.escalatesAt = undefined; // it has escalated; no longer pending
    this.notifier.notify("dispatcher", alert.patientId, {
      type: "alert_escalated",
      at: this.clock.now(),
      patientId: alert.patientId,
      alert,
    });
    this.repo.saveAlert(alert);
    this.audit("system", "escalate_alert", alert.id);
    this.emit("alert_escalated", alert.patientId, alert);
  }

  /** Start (or restart) the wait for "I am here". */
  private watchArrival(alert: Alert): void {
    this.clearArrival(alert);
    const wait = isDangerNeed(alert) ? this.config.dangerArrivalMs : this.config.arrivalTimeoutMs;
    alert.arriveBy = this.clock.now() + wait;
    this.arrivals.set(alert.id, this.scheduler.after(wait, () => this.overdue(alert.id)));
  }

  private clearArrival(alert: Alert): void {
    this.arrivals.get(alert.id)?.();
    this.arrivals.delete(alert.id);
    alert.arriveBy = undefined;
  }

  private overdue(alertId: string): void {
    const alert = this.repo.getAlert(alertId);
    if (!alert || isClosed(alert)) return;
    this.realert(alert, alert.realertReason ?? "late");
  }

  /** Alert the caregiver and the hospital again, and keep doing so until somebody reacts. */
  private realert(alert: Alert, reason: "late" | "recalled"): void {
    alert.realertAt = this.clock.now();
    alert.realertReason = reason;
    alert.realertCount = (alert.realertCount ?? 0) + 1;
    this.watchArrival(alert);
    alert.arriveBy = undefined; // already overdue; the timer only repeats the alert
    for (const role of ["family_caregiver", "dispatcher"] as const) {
      if (!alert.notified.includes(role)) alert.notified.push(role);
      this.notifier.notify(role, alert.patientId, { type: "alert_realerted", at: alert.realertAt, patientId: alert.patientId, alert });
    }
    this.repo.saveAlert(alert);
    this.audit("system", `realert_${reason}`, alert.id);
    this.emit("alert_realerted", alert.patientId, alert);
  }

  private clearEscalation(alertId: string): void {
    const cancel = this.escalations.get(alertId);
    if (cancel) {
      cancel();
      this.escalations.delete(alertId);
    }
  }

  /** Patient made their cancel gesture. Only retracts inside the window (D7). */
  onCancelGesture(patientId: string): Alert | null {
    const alert = this.repo.getOpenAlertForPatient(patientId);
    if (!alert) return null;
    if (this.clock.now() > alert.provisionalUntil) return alert; // window passed, no-op
    alert.status = "cancelled";
    alert.outcome = "false_alarm";
    alert.resolvedAt = this.clock.now();
    alert.escalatesAt = undefined;
    alert.realertAt = undefined;
    this.clearArrival(alert);
    this.clearEscalation(alert.id);
    this.repo.saveAlert(alert);
    this.audit("system", "cancel_alert", alert.id);
    this.emit("alert_cancelled", patientId, alert);
    return alert;
  }

  /**
   * The first person to acknowledge is kept. A late "on my way" never reopens a
   * closed alert and never moves a dispatched one back to acknowledged.
   * After a re-alert, anyone may answer again: the name changes, the first
   * answer time stays.
   */
  acknowledge(alertId: string, userId: string): Alert {
    const alert = this.require(alertId);
    if (isClosed(alert) || (alert.acknowledgedAt != null && alert.realertAt == null)) return alert;
    if (alert.status !== "dispatched") alert.status = "acknowledged";
    if (alert.acknowledgedAt != null) alert.renewedAt = this.clock.now();
    alert.acknowledgedAt ??= this.clock.now();
    alert.realertAt = undefined;
    alert.realertReason = undefined;
    alert.arrivedAt = undefined;
    alert.arrivedByUserId = undefined;
    this.watchArrival(alert);
    alert.acknowledgedByUserId = userId;
    alert.escalatesAt = undefined;
    this.clearEscalation(alert.id);
    this.repo.saveAlert(alert);
    this.audit(userId, "acknowledge_alert", alert.id);
    this.emit("alert_acknowledged", alert.patientId, alert);
    return alert;
  }

  /** Somebody is with the patient. Stops the reminders; does not close the call. */
  arrive(alertId: string, userId: string): Alert {
    const alert = this.require(alertId);
    if (isClosed(alert) || (alert.arrivedAt != null && alert.realertAt == null)) return alert;
    const now = this.clock.now();
    if (alert.acknowledgedAt == null) {
      if (alert.status !== "dispatched") alert.status = "acknowledged";
      alert.acknowledgedAt = now;
      alert.acknowledgedByUserId = userId;
    }
    alert.arrivedAt = now;
    alert.arrivedByUserId = userId;
    alert.realertAt = undefined;
    alert.realertReason = undefined;
    alert.escalatesAt = undefined;
    this.clearEscalation(alert.id);
    this.clearArrival(alert);
    this.repo.saveAlert(alert);
    this.audit(userId, "arrive_alert", alert.id);
    this.emit("alert_arrived", alert.patientId, alert);
    return alert;
  }

  dispatch(alertId: string, userId: string): Alert {
    const alert = this.require(alertId);
    if (isClosed(alert) || alert.dispatchedAt != null) return alert;
    alert.status = "dispatched";
    alert.dispatchedAt = this.clock.now();
    // The hospital has decided; a new call from the patient still alerts again.
    alert.realertAt = undefined;
    alert.realertReason = undefined;
    this.clearArrival(alert);
    this.repo.saveAlert(alert);
    this.audit(userId, "dispatch_alert", alert.id);
    this.emit("alert_dispatched", alert.patientId, alert);
    return alert;
  }

  resolve(alertId: string, outcome: AlertOutcome, userId: string): Alert {
    const alert = this.require(alertId);
    if (isClosed(alert)) return alert; // the first outcome recorded stands
    alert.status = "resolved";
    alert.outcome = outcome;
    alert.resolvedAt = this.clock.now();
    alert.escalatesAt = undefined;
    alert.realertAt = undefined;
    this.clearArrival(alert);
    this.clearEscalation(alert.id);
    this.repo.saveAlert(alert);
    this.audit(userId, "resolve_alert", alert.id);
    this.emit("alert_resolved", alert.patientId, alert);
    return alert;
  }

  /** The patient picked what they need for their open call. Null when no call is open. */
  setNeed(patientId: string, need: NeedId, detail?: NeedDetailId): Alert | null {
    const alert = this.repo.getOpenAlertForPatient(patientId);
    if (!alert) return null;
    alert.need = need;
    alert.needDetail = detail;
    alert.needAt = this.clock.now();
    if (isDangerNeed(alert) && alert.arriveBy != null && alert.arriveBy > this.clock.now() + this.config.dangerArrivalMs) this.watchArrival(alert);
    this.repo.saveAlert(alert);
    this.audit("system", "set_need", alert.id);
    this.emit("alert_updated", patientId, alert);
    return alert;
  }

  /** Sensor or phone heartbeat. A silent failure is the worst outcome. */
  onDeviceHealth(patientId: string, health: SensorHealth): void {
    const bad = !health.connected || (health.batteryPct !== null && health.batteryPct <= this.config.lowBatteryPct);
    if (!bad) return;
    this.notifier.notify("family_caregiver", patientId, {
      type: "device_offline",
      at: this.clock.now(),
      patientId,
      health,
    });
    this.audit("system", health.connected ? "device_low_battery" : "device_offline", patientId);
    this.emit("device_offline", patientId, undefined, health);
  }

  private require(alertId: string): Alert {
    const alert = this.repo.getAlert(alertId);
    if (!alert) throw new NotFoundError(`unknown alert: ${alertId}`);
    return alert;
  }
}
