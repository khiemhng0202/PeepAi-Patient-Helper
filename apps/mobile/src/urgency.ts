import type { Alert } from "@peep/types";
import type { PatientWithHealth } from "./api";
import type { Strings } from "./i18n";
import { duration, needText } from "./voiceAnswers.ts";

// Which call goes first, what to read to 115, and what the start-of-shift check found.
// Plain rules on the app's own data; nothing here is sent anywhere.

const isOpen = (a: Alert) => a.status !== "resolved" && a.status !== "cancelled";

/** Same rule as isDangerNeed in @peep/types (a test keeps them equal): trouble breathing, or pain in the chest. */
export const isDangerNeed = (a: Pick<Alert, "need" | "needDetail">) => a.need === "breath" || (a.need === "pain" && a.needDetail === "chest");
export const isDanger = (a: Alert) => isOpen(a) && isDangerNeed(a);
/** Nobody has it, or it was answered and the patient still needs a person. */
export const needsPerson = (a: Alert) => isOpen(a) && (a.realertAt != null || a.status === "created" || a.status === "delivered");
export const isWithPatient = (a: Alert) => isOpen(a) && a.arrivedAt != null && a.realertAt == null;

/** Dangerous needs, then calls nobody has, then the longest wait. Someone at the bedside goes last. */
export function byPriority(a: Alert, b: Alert): number {
  const rank = (x: Alert) => [isWithPatient(x) ? 1 : 0, isDanger(x) ? 0 : 1, needsPerson(x) ? 0 : 1, x.createdAt];
  const [p, q] = [rank(a), rank(b)];
  const i = p.findIndex((v, k) => v !== q[k]);
  return i < 0 ? 0 : p[i]! - q[i]!;
}

export type Answer = "yes" | "no" | null;
export interface Card115 {
  rows: { label: string; value: string }[];
  /** The same facts as one text to read out. */
  text: string;
  ward: boolean;
}

/** What the 115 operator asks for, in the order to say it. Unknown stays "not known": never guessed. */
export function card115(a: Alert, p: PatientWithHealth | undefined, awake: Answer, breathing: Answer, now: number, t: Strings): Card115 {
  const ward = p?.locationType === "ward";
  const l = p?.location;
  const place = ward ? t.c115_ward.replace("{room}", l?.room ?? "?").replace("{ward}", l?.ward ?? "?") : l?.address?.trim() || t.c115_noAddress;
  const time = new Date(a.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const contact = p?.emergencyContacts?.[0];
  const known = (p?.conditions ?? []).map((c) => (t[`cond_${c.replace("-", "_")}` as keyof Strings] as string) ?? c).join(", ");
  const rows = [
    { label: t.c115_place, value: place },
    { label: t.c115_awake, value: awake === "yes" ? t.c115_isAwake : awake === "no" ? t.c115_notAwake : t.c115_unknown },
    { label: t.c115_breathing, value: breathing === "yes" ? t.c115_isBreathing : breathing === "no" ? t.c115_notBreathing : t.c115_unknown },
    { label: t.c115_need, value: needText(a, t) || t.c115_noNeed },
    { label: t.c115_since, value: t.c115_sinceValue.replace("{time}", time).replace("{ago}", duration(now - a.createdAt, t)) },
    { label: t.c115_who, value: [p?.displayName ?? "", known || t.c115_noConditions].filter(Boolean).join(". ") },
    { label: t.c115_contact, value: contact ? `${contact.name}, ${contact.phone}` : t.c115_noContact },
  ];
  return { rows, ward, text: `${t.c115_open} ${rows.map((r) => `${r.label}: ${r.value.replace(/\.$/, "")}.`).join(" ")}` };
}

export type Level = "ok" | "warn" | "bad";
/** Sensors that would fail in silence. A patient without a sensor reading is on the simulated sensor. */
export function sensorCheck(patients: PatientWithHealth[], t: Strings): { level: Level; text: string } {
  const lost = patients.filter((p) => p.sensorHealth && !p.sensorHealth.connected);
  const low = patients.filter((p) => p.sensorHealth?.connected && p.sensorHealth.batteryPct != null && p.sensorHealth.batteryPct <= 15);
  const names = (l: PatientWithHealth[]) => l.map((p) => p.displayName).join(", ");
  if (lost.length > 0) return { level: "bad", text: t.chk_sensorLost.replace("{names}", names(lost)) };
  if (low.length > 0) return { level: "warn", text: t.chk_sensorLow.replace("{names}", names(low)) };
  const sim = patients.filter((p) => !p.sensorHealth).length;
  return sim > 0 ? { level: "warn", text: t.chk_sensorSim.replace("{n}", String(sim)) } : { level: "ok", text: t.chk_sensorOk };
}
