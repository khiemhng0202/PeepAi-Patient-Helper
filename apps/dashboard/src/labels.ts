import { isDangerNeed } from "@peep/types";
import type { Alert, AlertOutcome, CareCategory, NeedDetailId, NeedId, PatientProfile, Role } from "@peep/types";

// Vietnamese labels and display formatting. No alert logic lives here beyond
// reading status fields.

export const PATTERN_VI: Record<string, string> = {
  double_bite: "Cắn hai lần",
  triple_bite: "Cắn ba lần",
  long_clench: "Nghiến giữ lâu",
  bite_pause_bite: "Cắn – dừng – cắn",
};

export const STATUS_VI: Record<Alert["status"], string> = {
  created: "Mới",
  delivered: "Mới",
  acknowledged: "Đã nhận",
  dispatched: "Đã điều xe",
  resolved: "Đã xử lý",
  cancelled: "Hủy (báo giả)",
};

export const OUTCOME_VI: Record<AlertOutcome, string> = {
  real_emergency: "Cấp cứu thật",
  false_alarm: "Báo giả",
  test: "Thử nghiệm",
};

/** Same wording as the patient's board in the mobile app (i18n.ts). */
export const NEED_VI: Record<NeedId, string> = {
  pain: "Đau",
  breath: "Khó thở, cần hút đờm",
  thirst: "Khát nước, khô môi",
  position: "Đổi tư thế",
  toilet: "Vệ sinh",
  temperature: "Nóng hoặc lạnh",
  fear: "Sợ, muốn gặp người nhà",
  other: "Việc khác",
};
const DETAIL_VI: Record<NeedDetailId, string> = { head: "ở đầu", throat: "ở họng", chest: "ở ngực", belly: "ở bụng", back: "ở lưng", limb: "ở tay chân", hot: "đang nóng", cold: "đang lạnh", go: "muốn đi vệ sinh", change: "cần thay tã", left: "nghiêng trái", right: "nghiêng phải", sit: "muốn ngồi dậy" };
/** "Đau, ở bụng": the need with its second answer, if any. */
export const needVi = (a: { need?: NeedId; needDetail?: NeedDetailId }) => (a.need ? NEED_VI[a.need] + (a.needDetail ? `, ${DETAIL_VI[a.needDetail]}` : "") : "");

export const CARE_CATEGORY_VI: Record<CareCategory, string> = {
  rehab: "Phục hồi chức năng",
  coma_disability: "Hôn mê / khuyết tật",
};

export const ROLE_VI: Record<Role, string> = {
  patient: "Bệnh nhân",
  family_caregiver: "Người chăm",
  nurse: "Điều dưỡng",
  doctor: "Bác sĩ",
  dispatcher: "Điều phối viên",
};

// Display names for the seeded conditions; anything else is shown as recorded.
export const CONDITION_VI: Record<string, string> = {
  stroke: "Đột quỵ",
  bruxism: "Nghiến răng",
  "post-surgery": "Sau phẫu thuật",
};

export const isOpen = (a: Alert) => a.status !== "resolved" && a.status !== "cancelled";
export const isUrgent = (a: Alert, p?: PatientProfile) =>
  (p?.dependencyLevel === "high" || a.notified.includes("dispatcher") || isDangerNeed(a)) && isOpen(a);

export const isDanger = (a: Alert) => isOpen(a) && isDangerNeed(a);
/** Nobody has it, or it was answered and the patient still needs a person. */
export const needsPerson = (a: Alert) => isOpen(a) && (a.realertAt != null || (a.acknowledgedAt == null && a.dispatchedAt == null));
export const isWithPatient = (a: Alert) => isOpen(a) && a.arrivedAt != null && a.realertAt == null;
export const realertText = (a: Alert) => (a.realertReason === "recalled" ? "Bệnh nhân gọi lại" : "Chưa ai tới");

/** Queue order: dangerous needs, then urgent, then those nobody has, then the longest wait. Someone at the bedside goes last. */
export function byPriority(patients: Record<string, PatientProfile>) {
  const rank = (a: Alert) => [isOpen(a) ? 0 : 1, isWithPatient(a) ? 1 : 0, isDanger(a) ? 0 : 1, isUrgent(a, patients[a.patientId]) ? 0 : 1, needsPerson(a) ? 0 : 1, a.createdAt];
  return (a: Alert, b: Alert) => {
    const [x, y] = [rank(a), rank(b)];
    const i = x.findIndex((v, k) => v !== y[k]);
    return i < 0 ? 0 : x[i]! - y[i]!;
  };
}

export function patientLocation(p?: PatientProfile): string {
  if (!p) return "";
  if (p.locationType === "ward") return `Phòng ${p.location.room ?? "?"} · Khoa ${p.location.ward ?? "?"}`;
  return p.location.address ?? "Tại nhà";
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter((w) => !/^\d+$/.test(w));
  const pick = parts.length ? parts : name.trim().split(/\s+/);
  return pick.slice(-2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

export function age(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Waiting time while open; once closed, how long the alert lasted. */
export function elapsed(a: Alert, now: number): string {
  return age((isOpen(a) ? now : a.resolvedAt ?? now) - a.createdAt);
}

export function hms(ms: number): string {
  return new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** How to make each pattern. Timings follow packages/core/src/presets.ts. */
export const PATTERN_HOW: Record<string, string> = {
  double_bite: "Hai lần cắn trong 1,5 giây",
  triple_bite: "Ba lần cắn trong 2,5 giây",
  long_clench: "Nghiến giữ ít nhất 1,5 giây",
  bite_pause_bite: "Cắn, nghỉ 0,7 đến 2 giây, rồi cắn lại",
};

/**
 * Why this pattern was suggested. The API does not send the reason, so this
 * repeats the wording of ruleExplainer in packages/core/src/recommender.ts and
 * stays silent if the profile and the active pattern do not match those rules.
 */
export function patternReason(p: PatientProfile): string | null {
  if (p.helpPatternId === "bite_pause_bite" && p.involuntaryJawActivity)
    return "Bệnh nhân có cử động hàm không chủ ý, nên chọn cắn – dừng – cắn để tránh báo động giả.";
  if (p.helpPatternId === "bite_pause_bite" && (p.jawControl === "low" || p.fatigue === "high"))
    return "Khả năng kiểm soát hàm thấp hoặc dễ mệt, nên chọn cắn – dừng – cắn với dung sai thời gian rộng hơn.";
  if (p.helpPatternId === "double_bite" && !p.involuntaryJawActivity && p.jawControl === "normal" && p.fatigue === "normal")
    return "Bệnh nhân kiểm soát hàm tốt, nên chọn cắn hai lần cho nhanh và dễ thực hiện.";
  return null;
}
