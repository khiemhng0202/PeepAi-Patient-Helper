import { useState } from "react";
import type { Alert, NeedId, PatientProfile } from "@peep/types";
import { NEED_VI, needVi, OUTCOME_VI, STATUS_VI, age, hms, isOpen, patientLocation } from "./labels.ts";
import { Button, Chip } from "./ui.tsx";

// Shift summary and handover note, worked out from the alerts the board already
// has. Plain counting, no generative AI, so every line can be traced to an alert.
// A false-alarm note is a prompt for a clinician, never an automatic change.

const FALSE_ALARM_NOTE = 2;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function summarise(alerts: Alert[], patients: Record<string, PatientProfile>) {
  const closed = alerts.filter((a) => !isOpen(a));
  const waits = alerts.filter((a) => a.acknowledgedAt != null).map((a) => a.acknowledgedAt! - a.createdAt);
  const count = (f: (a: Alert) => boolean) => alerts.filter(f).length;
  const needs = new Map<NeedId, number>();
  for (const a of alerts) if (a.need) needs.set(a.need, (needs.get(a.need) ?? 0) + 1);
  const falseBy = new Map<string, number>();
  for (const a of alerts) if (a.status === "cancelled" || a.outcome === "false_alarm") falseBy.set(a.patientId, (falseBy.get(a.patientId) ?? 0) + 1);
  return {
    total: alerts.length,
    open: alerts.filter(isOpen),
    real: count((a) => a.outcome === "real_emergency"),
    falseAlarm: count((a) => a.status === "cancelled" || a.outcome === "false_alarm"),
    test: count((a) => a.status === "resolved" && a.outcome === "test"),
    closed: closed.length,
    medianAck: median(waits),
    maxAck: waits.length ? Math.max(...waits) : null,
    needs: [...needs].sort((a, b) => b[1] - a[1]),
    review: [...falseBy].filter(([, n]) => n >= FALSE_ALARM_NOTE).map(([id, n]) => ({ patient: patients[id], id, n })),
    since: alerts.length ? Math.min(...alerts.map((a) => a.createdAt)) : null,
  };
}

/** Plain text a nurse can paste into a chat or the ward book. */
export function handoverText(alerts: Alert[], patients: Record<string, PatientProfile>, now: number): string {
  const s = summarise(alerts, patients);
  const who = (id: string) => `${patients[id]?.displayName ?? id} (${patientLocation(patients[id]) || "chưa rõ vị trí"})`;
  const lines = [
    `BÀN GIAO CA – PEEP AI (bản thử nghiệm, dữ liệu mô phỏng), lập lúc ${hms(now)}`,
    `Tổng ${s.total} cuộc gọi${s.since ? ` từ ${hms(s.since)}` : ""}: ${s.open.length} đang mở, ${s.real} cấp cứu thật, ${s.falseAlarm} báo giả, ${s.test} thử nghiệm.`,
  ];
  if (s.medianAck != null) lines.push(`Thời gian đến lúc có người nhận: trung vị ${age(s.medianAck)}, lâu nhất ${age(s.maxAck!)}.`);
  if (s.open.length) {
    lines.push("", "CẦN THEO DÕI TIẾP:");
    for (const a of s.open) lines.push(`- ${who(a.patientId)}: ${STATUS_VI[a.status].toLowerCase()}, gọi lúc ${hms(a.createdAt)}${a.need ? `, cần ${needVi(a).toLowerCase()}` : ""}.`);
  }
  if (s.review.length) {
    lines.push("", "ĐỀ NGHỊ BÁC SĨ XEM LẠI MẪU GỌI CỨU:");
    for (const r of s.review) lines.push(`- ${who(r.id)}: ${r.n} lần báo giả.`);
  }
  lines.push("", "Tự tổng hợp từ bảng điều phối. Người trực kiểm tra lại trước khi bàn giao.");
  return lines.join("\n");
}

export function ShiftReport({ alerts, patients, now }: { alerts: Alert[]; patients: Record<string, PatientProfile>; now: number }) {
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const s = summarise(alerts, patients);
  const text = handoverText(alerts, patients, now);
  const facts: [string, string][] = [
    ["Cuộc gọi", String(s.total)],
    ["Đang mở", String(s.open.length)],
    ["Cấp cứu thật", String(s.real)],
    ["Báo giả", String(s.falseAlarm)],
    ["Trung vị đến lúc có người nhận", s.medianAck == null ? "—" : age(s.medianAck)],
    ["Lâu nhất", s.maxAck == null ? "—" : age(s.maxAck)],
  ];

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section id="report" className="mt-7 scroll-mt-6" aria-labelledby="report-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="report-title" className="text-xl font-semibold">Tổng kết ca và bàn giao</h2>
        <p className="text-sm text-mutedfg">Đếm từ các cảnh báo trên bảng, không dùng AI tạo sinh</p>
      </div>
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        {s.total === 0 ? (
          <p className="text-mutedfg">Chưa có cuộc gọi nào để tổng kết.</p>
        ) : (
          <>
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3">
              {facts.map(([k, v]) => (
                <div key={k} className="rounded-lg bg-bg px-3 py-2">
                  <dt className="text-sm text-mutedfg">{k}</dt>
                  <dd className="tnum text-2xl font-semibold">{v}</dd>
                </div>
              ))}
            </dl>

            {s.needs.length > 0 && (
              <div className="mt-4">
                <h3 className="font-semibold">Bệnh nhân đã báo cần</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {s.needs.map(([n, c]) => <li key={n}><Chip tone="brand">{NEED_VI[n]} · {c}</Chip></li>)}
                </ul>
              </div>
            )}

            {s.review.length > 0 && (
              <div className="mt-4 rounded-lg border border-warn/40 bg-warnsoft p-3 text-warn">
                <h3 className="font-semibold">Nên nhờ bác sĩ xem lại mẫu gọi cứu</h3>
                <ul className="mt-1 list-disc pl-5">
                  {s.review.map((r) => <li key={r.id}>{r.patient?.displayName ?? r.id}: {r.n} lần báo giả trong ca.</li>)}
                </ul>
                <p className="mt-1 text-sm">PEEP không tự đổi mẫu. Bác sĩ hoặc điều dưỡng quyết định.</p>
              </div>
            )}

            <h3 className="mt-5 font-semibold">Bản bàn giao</h3>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-bg p-3 font-sans text-base" tabIndex={0} aria-label="Nội dung bản bàn giao">{text}</pre>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button onClick={() => void copy()}>Sao chép bản bàn giao</Button>
              <p role="status" className="text-mutedfg">
                {copied === "ok" ? "Đã sao chép." : copied === "failed" ? "Trình duyệt chặn sao chép. Hãy bôi đen đoạn trên rồi chép." : ""}
              </p>
            </div>
            <p className="mt-2 text-sm text-mutedfg">Chỉ tính các cảnh báo máy chủ còn giữ. Kiểm tra lại trước khi bàn giao.</p>
          </>
        )}
      </div>
    </section>
  );
}

export { OUTCOME_VI };
