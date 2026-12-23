import type { Alert, NeedId } from "@peep/types";
import type { MyAlert } from "./api";
import type { Strings } from "./i18n";
import { plain } from "./voiceIntent.ts";

// Spoken answers built from the app's own data, on the phone. Two rules: never say that
// someone is coming unless they answered the call, and count calls without judging health.

const hm = (ms: number) => new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
const isOpen = (a: Alert) => a.status !== "resolved" && a.status !== "cancelled";

export function duration(ms: number, t: Strings): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? fill(t.durSeconds, { n: s }) : s < 5400 ? fill(t.durMinutes, { n: Math.round(s / 60) }) : fill(t.durHours, { n: Math.round(s / 3600) });
}

/** "Đau, ở bụng" */
export function needText(a: Pick<Alert, "need" | "needDetail">, t: Strings): string {
  if (!a.need) return "";
  return t[`need_${a.need}` as keyof Strings] + (a.needDetail ? `, ${t[`detail_${a.needDetail}` as keyof Strings]}` : "");
}

/** "Có ai tới chưa?" */
export function statusText({ alert, answeredBy, arrivedBy }: MyAlert, now: number, t: Strings): string {
  if (!alert || !isOpen(alert)) return t.st_none;
  const out = [fill(t.st_sent, { time: hm(alert.createdAt), ago: duration(now - alert.createdAt, t) })];
  if (alert.status === "dispatched") out.push(t.st_dispatched);
  if (alert.realertAt != null) return [...out, t.st_realerted, t.st_urgent].join(" ");
  if (arrivedBy) return [...out, arrivedText(arrivedBy, t)].join(" ");
  if (answeredBy) {
    const v = { name: answeredBy.name ?? "", time: hm(answeredBy.at) };
    out.push(fill(answeredBy.role === "family_caregiver" ? t.st_caregiver : t.st_hospital, v), t.st_noEta);
  } else if (alert.status !== "dispatched") {
    out.push(t.st_nobody);
    if (alert.notified.includes("dispatcher")) out.push(t.st_hospitalTold);
    else if (alert.escalatesAt != null && alert.escalatesAt > now) out.push(fill(t.st_willTell, { ago: duration(alert.escalatesAt - now, t) }));
    out.push(t.st_urgent);
  }
  return out.join(" ");
}

/** "care1 báo đã tới. Nếu chưa thấy ai, gọi lại." Someone else pressed the button, so the patient can say otherwise. */
export const arrivedText = (by: NonNullable<MyAlert["arrivedBy"]>, t: Strings) => `${by.role === "family_caregiver" ? fill(t.st_arrived, { name: by.name ?? "" }) : t.st_arrivedHospital} ${t.st_arrivedNot}`;

const STEPS = [0.5, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60];
/** What the phone says by itself while the patient waits. The key changes when there is something to say. */
export function waitingNews({ alert, answeredBy, arrivedBy }: MyAlert, now: number, t: Strings): { key: string; text: string } | null {
  if (!alert || !isOpen(alert)) return null;
  if (alert.realertAt != null) return { key: `${alert.id}:again:${alert.realertAt}`, text: `${t.st_realerted} ${(alert.realertCount ?? 1) > 1 ? t.st_urgent : ""}`.trim() };
  if (arrivedBy) return { key: `${alert.id}:here:${arrivedBy.at}`, text: arrivedText(arrivedBy, t) };
  if (alert.status === "dispatched") return { key: `${alert.id}:car`, text: t.st_dispatched };
  // Answering is announced on its own; after that, say every few minutes that the call is still open.
  const from = answeredBy ? answeredBy.at : alert.createdAt;
  const step = STEPS.filter((m) => m >= (answeredBy ? 3 : 0) && now - from >= m * 60_000).at(-1);
  if (step == null) return null;
  const key = `${alert.id}:${answeredBy ? "on" : "wait"}:${step}`;
  if (answeredBy) return { key, text: `${fill(answeredBy.role === "family_caregiver" ? t.st_caregiver : t.st_hospital, { name: answeredBy.name ?? "", time: hm(answeredBy.at) })} ${t.st_stillOpen}` };
  const out = [fill(t.st_waited, { ago: duration(now - from, t) }), t.st_nobody];
  if (alert.notified.includes("dispatcher")) out.push(t.st_hospitalTold);
  if (step >= 2) out.push(t.st_urgent);
  return { key, text: out.join(" ") };
}

export function clockText(now: number, t: Strings): string {
  const d = new Date(now);
  return fill(t.clockSay, { hour: d.getHours(), minute: d.getMinutes(), day: t.weekdays.split(",")[d.getDay()]!, date: d.getDate(), month: d.getMonth() + 1 });
}

type Person = { id: string; displayName: string };
/** The patients a question names: "bà A", "Nguyễn Thị A". Empty when it names nobody. */
export function named(question: string, patients: Person[]): Person[] {
  const q = ` ${plain(question)} `;
  const full = patients.filter((p) => q.includes(` ${plain(p.displayName)} `));
  if (full.length > 0) return full;
  return patients.filter((p) => new RegExp(` (?:ba|ong|co|chu|bac|anh|chi|em|me|bo|cu|benh nhan|thi|van) ${plain(p.displayName).split(" ").at(-1)} `).test(q));
}

/** "Hôm nay bà A gọi mấy lần, cần gì?" */
export function summaryText(question: string, alerts: Alert[], patients: Person[], now: number, t: Strings): string {
  const who = named(question, patients);
  const day = new Date(now).setHours(0, 0, 0, 0);
  const mine = alerts.filter((a) => a.createdAt >= day && (who.length === 0 || who.some((p) => p.id === a.patientId))).sort((a, b) => a.createdAt - b.createdAt);
  const name = who.length > 0 ? who.map((p) => p.displayName).join(", ") : t.su_everyone;
  if (mine.length === 0) return fill(t.su_none, { name });
  const nameOf = (id: string) => patients.find((p) => p.id === id)?.displayName ?? "";
  const out = [fill(t.su_calls, { name, n: mine.length })];
  const again = mine.reduce((x, a) => x + a.repeatCount, 0);
  if (again > 0) out.push(fill(t.su_again, { n: again }));
  if (who.length !== 1) {
    const by = new Map<string, number>();
    for (const a of mine) by.set(a.patientId, (by.get(a.patientId) ?? 0) + 1);
    if (by.size > 1) out.push(`${[...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => fill(t.su_each, { name: nameOf(id), n })).join(", ")}.`);
  }
  const needs = new Map<NeedId, number>();
  for (const a of mine) if (a.need) needs.set(a.need, (needs.get(a.need) ?? 0) + 1);
  if (needs.size > 0) out.push(fill(t.su_needs, { list: [...needs].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => fill(t.su_need, { need: (t[`need_${n}` as keyof Strings] as string).toLowerCase(), n: c })).join("; ") }));
  const waits = mine.filter((a) => a.acknowledgedAt != null).map((a) => a.acknowledgedAt! - a.createdAt);
  if (waits.length > 0) out.push(fill(t.su_longest, { ago: duration(Math.max(...waits), t) }));
  const last = mine.at(-1)!;
  out.push(fill(t.su_last, { time: hm(last.createdAt), name: who.length === 1 ? "" : ` (${nameOf(last.patientId)})`, need: last.need ? fill(t.su_lastNeed, { need: needText(last, t).toLowerCase() }) : "" }));
  const open = mine.filter(isOpen);
  if (open.length > 0) out.push(fill(t.su_open, { n: open.length }));
  return out.join(" ");
}
