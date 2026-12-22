import type { Alert, AlertOutcome, NeedId, Role, SensorHealth } from "@peep/types";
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
}

export const DEFAULT_CONFIG: AlertConfig = {
  retractWindowMs: 10_000,
  escalationTimeoutMs: 60_000,
  lowBatteryPct: 15,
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
    this.clearEscalation(alert.id);
    this.repo.saveAlert(alert);
    this.audit("system", "cancel_alert", alert.id);
    this.emit("alert_cancelled", patientId, alert);
    return alert;
  }

  /**
   * The first person to acknowledge is kept. A late "on my way" never reopens a
   * closed alert and never moves a dispatched one back to acknowledged.
   */
  acknowledge(alertId: string, userId: string): Alert {
    const alert = this.require(alertId);
    if (isClosed(alert) || alert.acknowledgedAt != null) return alert;
    if (alert.status !== "dispatched") alert.status = "acknowledged";
    alert.acknowledgedAt = this.clock.now();
    alert.acknowledgedByUserId = userId;
    alert.escalatesAt = undefined;
    this.clearEscalation(alert.id);
    this.repo.saveAlert(alert);
    this.audit(userId, "acknowledge_alert", alert.id);
    this.emit("alert_acknowledged", alert.patientId, alert);
    return alert;
  }

  dispatch(alertId: string, userId: string): Alert {
    const alert = this.require(alertId);
    if (isClosed(alert) || alert.dispatchedAt != null) return alert;
    alert.status = "dispatched";
    alert.dispatchedAt = this.clock.now();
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
    this.clearEscalation(alert.id);
    this.repo.saveAlert(alert);
    this.audit(userId, "resolve_alert", alert.id);
    this.emit("alert_resolved", alert.patientId, alert);
    return alert;
  }

  /** The patient picked what they need for their open call. Null when no call is open. */
  setNeed(patientId: string, need: NeedId): Alert | null {
    const alert = this.repo.getOpenAlertForPatient(patientId);
    if (!alert) return null;
    alert.need = need;
    alert.needAt = this.clock.now();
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
