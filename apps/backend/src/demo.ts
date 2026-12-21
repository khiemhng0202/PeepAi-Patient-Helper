import type { AlertService } from "./domain/alert-service.ts";

/**
 * Scripted demo for round one. Made-up data: no real sensor and no real model.
 * Plays a timeline against the alert service so a judge watching the dashboard
 * sees the whole flow: VNPT AI pattern choice, urgent vs caregiver-first
 * routing, a cancelled false alarm, auto-escalation, the acknowledge to resolve
 * lifecycle, and a device-offline warning.
 *
 * Use the short demo config in index.ts (retract 6s, escalation 8s) so the
 * timeline fits in one viewing.
 */
export function playDemo(service: AlertService, log: (s: string) => void = console.log): void {
  const at = (ms: number, fn: () => void) => setTimeout(fn, ms);
  let a204 = "";

  log("▶ PEEP demo (dữ liệu mô phỏng) — VNPT AI đang giám sát 3 bệnh nhân.");

  at(1500, () => {
    a204 = service.onHelpDetected("p-ward-204").id;
    log("1) Phòng 204 (cụ bà đột quỵ) cắn hai lần → BÁO ĐỘNG KHẨN, gửi đồng thời bệnh viện và người chăm.");
  });

  at(4000, () => {
    service.onHelpDetected("p-ward-204");
    log("2) Cụ cắn thêm lần nữa → mức khẩn tăng (×2).");
  });

  at(7000, () => {
    service.onHelpDetected("p-home-brux");
    log("3) Bệnh nhân tại nhà (nghiến răng ban đêm) cắn–dừng–cắn → gửi người chăm trước. VNPT AI chọn mẫu này để tránh báo giả.");
  });

  at(9000, () => {
    service.onHelpDetected("p-ward-211");
    log("4) Phòng 211 vô tình kích hoạt…");
  });

  at(12000, () => {
    service.onCancelGesture("p-ward-211");
    log("   → trong 6 giây bệnh nhân làm mẫu hủy → tự chuyển thành BÁO GIẢ.");
  });

  // p-home-brux was fired at 7s with an 8s escalation window, so the service
  // escalates it to the hospital automatically around 15s.
  at(15500, () => log("5) Bệnh nhân tại nhà chưa ai nhận sau 8 giây → tự leo thang lên bệnh viện."));

  at(18000, () => {
    if (a204) service.acknowledge(a204, "u-nurse1");
    log("6) Điều dưỡng nhận ca phòng 204…");
  });
  at(20000, () => {
    if (a204) service.dispatch(a204, "u-disp1");
  });
  at(22000, () => {
    if (a204) service.resolve(a204, "real_emergency", "u-disp1");
    log("   → điều xe cấp cứu → xử lý xong (cấp cứu thật).");
  });

  at(24000, () => {
    service.onDeviceHealth("p-ward-211", { connected: false, batteryPct: null, lastSampleT: null });
    log("7) Cảm biến phòng 211 mất kết nối → cảnh báo người chăm (tránh hỏng âm thầm).");
    log("Demo xong. Bảng điều phối giữ nguyên trạng thái để trình bày.");
  });
}
