import type { Role } from "@peep/types";
import type { AlertEvent, Notifier } from "../domain/ports.ts";

/**
 * v1 notifier: logs instead of sending. Push to the caregiver app would go
 * through Expo; SMS is the mocked fallback when push is unacknowledged. Both
 * are stubbed here and recorded so they can be inspected.
 */
export class LoggingNotifier implements Notifier {
  sent: { role: Role; patientId: string; event: AlertEvent; channel: "push" | "sms" }[] = [];

  notify(role: Role, patientId: string, event: AlertEvent): void {
    const channel = role === "family_caregiver" ? "push" : "push";
    this.sent.push({ role, patientId, event, channel });
    console.log(`[notify:${channel}] -> ${role} (patient ${patientId}): ${event.type}`);
  }
}
