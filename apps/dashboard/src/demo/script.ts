import { strings, type Lang, type Strings } from "../../../mobile/src/i18n.ts";
import type { Director, Seat, StageBox, StageClock } from "./stage.ts";

// The story the presentation plays, in both languages. Phone buttons are named
// through the app's own strings, so a renamed button cannot break the script.

export type { Lang };
type Both = Record<Lang, string>;

export interface Scene {
  who: Seat; // whose hands do the work: the icon in the workflow
  watch: Seat[]; // the screens to look at
  tab: Both; // short name, for the workflow
  title: Both;
  body: Both;
  play(s: Stage): Promise<void>;
}

export interface Stage {
  d: Director;
  t: Strings;
  lang: Lang;
  box: StageBox;
  clock: StageClock;
}

const CAST: Record<Lang, { patient: string; where: string; contact: string; condition: string }> = {
  en: { patient: "Mrs. Hoa", where: "District 7, HCMC", contact: "Minh (son)", condition: "stroke" },
  vi: { patient: "Bà Hoa", where: "Quận 7, TP.HCM", contact: "Minh (con trai)", condition: "đột quỵ" },
};

export const textsFor = (lang: Lang): Strings => strings[lang];

export const SCENES: Scene[] = [
  {
    who: "caregiver",
    watch: ["caregiver"],
    tab: { en: "Sign up", vi: "Đăng ký" },
    title: { en: "Linh signs up as a caregiver", vi: "Linh đăng ký làm người chăm" },
    body: { en: "A family member creates an account with a phone number.", vi: "Người nhà tạo tài khoản bằng số điện thoại." },
    async play({ d, t }) {
      await d.wait(900);
      await d.tap("caregiver", `${t.iAmCaregiver}. ${t.caregiverHint}`);
      await d.tap("caregiver", t.toRegister);
      await d.type("caregiver", 0, "Linh");
      await d.type("caregiver", 1, "0900 000 002");
      await d.type("caregiver", 2, "made-up-1");
      await d.tap("caregiver", t.createAccount);
      await d.until("caregiver home", () => d.shows("caregiver", t.tabPatients));
      await d.wait(1200);
    },
  },
  {
    who: "caregiver",
    watch: ["caregiver"],
    tab: { en: "Add patient", vi: "Thêm bệnh nhân" },
    title: { en: "She adds her patient, Mrs. Hoa", vi: "Linh thêm bệnh nhân là bà Hoa" },
    body: { en: "Three short forms. PEEP then suggests a bite pattern: two quick bites.", vi: "Khai ba bước ngắn. PEEP gợi ý kiểu cắn phù hợp: cắn hai lần." },
    async play({ d, t, lang }) {
      const cast = CAST[lang];
      await d.tap("caregiver", t.tabPatients);
      await d.tap("caregiver", t.addFirstPatient);
      await d.type("caregiver", 0, cast.patient);
      await d.tap("caregiver", t.nextStep);
      await d.type("caregiver", 0, cast.where);
      await d.type("caregiver", 1, cast.contact);
      await d.type("caregiver", 2, "0900 000 001");
      await d.tap("caregiver", t.nextStep);
      await d.type("caregiver", 0, cast.condition);
      await d.tap("caregiver", t.finishAdd);
      await d.until("pairing code", () => d.shows("caregiver", t.pairCodeTitle));
      await d.wait(3200);
    },
  },
  {
    who: "patient",
    watch: ["caregiver", "patient"],
    tab: { en: "Link phone", vi: "Ghép máy" },
    title: { en: "Mrs. Hoa's phone is linked", vi: "Ghép điện thoại của bà Hoa" },
    body: { en: "The 6-digit code goes in once. From then on the phone waits for her bite.", vi: "Nhập mã 6 số một lần. Từ đó máy chờ đúng kiểu cắn của bà." },
    async play({ d, t }) {
      const code = await d.until("the code", () => d.textOf("caregiver").match(/\d{6}/)?.[0]);
      await d.tap("patient", `${t.iAmPatient}. ${t.patientHint}`);
      await d.type("patient", 0, code);
      await d.tap("patient", t.signIn);
      await d.tap("patient", t.confirmYes);
      await d.until("patient home", () => d.shows("patient", t.callForHelp));
      await d.tap("caregiver", t.tabAlerts);
      await d.wait(1400);
    },
  },
  {
    who: "patient",
    watch: ["patient"],
    tab: { en: "Bite twice", vi: "Cắn hai lần" },
    title: { en: "She bites twice to call for help", vi: "Bà cắn hai lần để gọi cứu" },
    body: { en: "The red button stands in for the jaw sensor. A false alarm can be cancelled within 10 seconds.", vi: "Nút đỏ thay cho cảm biến hàm. Báo nhầm thì hủy được trong 10 giây." },
    async play({ d, t }) {
      await d.wait(1200);
      await d.tap("patient", t.callForHelp);
      await d.until("sent", () => d.shows("patient", t.sent));
      await d.wait(5200);
    },
  },
  {
    who: "caregiver",
    watch: ["caregiver"],
    tab: { en: "Alert caregiver", vi: "Báo người chăm" },
    title: { en: "Linh is alerted first", vi: "Linh được báo trước" },
    body: { en: "Her phone shows who needs help, where, and how long until the hospital is alerted too.", vi: "Máy của Linh hiện ai cần giúp, ở đâu, và còn bao lâu thì báo bệnh viện." },
    async play({ d, t }) {
      await d.until("caregiver alert", () => d.shows("caregiver", t.onMyWay));
      await d.wait(6500);
    },
  },
  {
    who: "hospital",
    watch: ["caregiver", "hospital"],
    tab: { en: "A minute passes", vi: "Quá một phút" },
    title: { en: "A minute passes and nobody answers", vi: "Một phút trôi qua, chưa ai nhận" },
    body: { en: "PEEP passes the call to the hospital and the board turns red. This minute is sped up.", vi: "PEEP chuyển cuộc gọi sang bệnh viện, bảng điều phối chuyển đỏ. Phút này được tua nhanh." },
    async play({ d, box, clock }) {
      await d.wait(1200);
      try {
        await d.until("escalation", () => {
          if (d.skipping) clock.jump(5000);
          clock.setRate(10); // set on every look, so it is fast again after a pause
          return box.escalated();
        }, 20_000);
      } finally {
        clock.setRate(1);
      }
      await d.until("urgent on the board", () => d.shows("hospital", "KHẨN"));
      await d.wait(3200);
    },
  },
  {
    who: "hospital",
    watch: ["hospital", "patient"],
    tab: { en: "Hospital accepts", vi: "Bệnh viện nhận" },
    title: { en: "The hospital accepts the call", vi: "Bệnh viện nhận cuộc gọi" },
    body: { en: "Mrs. Hoa sees on her own phone that someone has answered.", vi: "Bà Hoa thấy ngay trên máy mình là đã có người nhận." },
    async play({ d, t, lang }) {
      await d.tap("hospital", { css: '[id^="alert-"]' }, lang === "en" ? "Open the alert" : undefined);
      await d.wait(900);
      await d.tap("hospital", "Nhận cảnh báo", lang === "en" ? "Accept the alert" : undefined);
      d.top("hospital");
      await d.until("patient sees the answer", () => d.shows("patient", t.hospitalGot));
      await d.wait(3400);
    },
  },
  {
    who: "hospital",
    watch: ["hospital", "patient"],
    tab: { en: "Send help, close", vi: "Điều xe, đóng ca" },
    title: { en: "Staff send help and close the case", vi: "Nhân viên điều xe rồi đóng ca" },
    body: { en: "They record the ambulance and the outcome. PEEP never sends one by itself.", vi: "Họ ghi lại việc điều xe và kết quả. PEEP không tự gọi xe." },
    async play({ d, t, lang }) {
      const en = lang === "en";
      await d.tap("hospital", "Điều xe cấp cứu", en ? "Record an ambulance" : undefined);
      await d.wait(500);
      await d.tap("hospital", "Xác nhận điều xe", en ? "Confirm" : undefined);
      d.top("hospital");
      await d.until("patient sees the ambulance", () => d.shows("patient", t.ambulanceLogged));
      await d.wait(2200);
      await d.tap("hospital", "Đóng cảnh báo", en ? "Close the alert" : undefined);
      await d.wait(400);
      await d.tap("hospital", { css: 'dialog[open] input[value="real_emergency"]' }, en ? "Real emergency" : undefined);
      await d.tap("hospital", { css: "dialog[open] button", text: "Đóng cảnh báo" }, en ? "Close the alert" : undefined);
      await d.until("patient is calm again", () => d.shows("patient", t.callForHelp));
      await d.wait(2600);
    },
  },
];

export const UI = {
  en: {
    window: "Demo",
    seat: { patient: "Patient's phone", caregiver: "Caregiver's phone", hospital: "Hospital dashboard" } as Record<Seat, string>,
    who: { patient: "Patient", caregiver: "Caregiver", hospital: "Hospital" } as Record<Seat, string>,
    note: "Simulated: made-up patients, running only in your browser",
    other: "Tiếng Việt",
    close: "Close",
    loading: "Loading the three screens",
    step: (n: number, of: number) => `Step ${n} of ${of}`,
    workflow: "Workflow",
    pause: "Pause",
    play: "Play",
    next: "Next",
    back: "Back",
    endTitle: "The whole workflow",
    endBody: "Eight steps, from signing up to closing the case.",
    again: "Play again",
    try: "Try it yourself",
    yoursTitle: "Your turn",
    yoursBody: "Press the red button on the patient's phone, then answer on either of the other two screens.",
    failedTitle: "The demo stopped",
    failedBody: "Something on the screens did not respond. Play it again to start over.",
  },
  vi: {
    window: "Trình diễn",
    seat: { patient: "Điện thoại bệnh nhân", caregiver: "Điện thoại người chăm", hospital: "Bảng điều phối bệnh viện" } as Record<Seat, string>,
    who: { patient: "Bệnh nhân", caregiver: "Người chăm", hospital: "Bệnh viện" } as Record<Seat, string>,
    note: "Mô phỏng: bệnh nhân không có thật, chỉ chạy trong trình duyệt của bạn",
    other: "English",
    close: "Đóng",
    loading: "Đang mở ba màn hình",
    step: (n: number, of: number) => `Bước ${n}/${of}`,
    workflow: "Quy trình",
    pause: "Tạm dừng",
    play: "Chạy tiếp",
    next: "Bước sau",
    back: "Quay lại",
    endTitle: "Toàn bộ quy trình",
    endBody: "Tám bước, từ lúc đăng ký đến lúc đóng ca.",
    again: "Xem lại",
    try: "Tự bấm thử",
    yoursTitle: "Tới lượt bạn",
    yoursBody: "Bấm nút đỏ trên điện thoại bệnh nhân, rồi trả lời trên một trong hai màn hình còn lại.",
    failedTitle: "Trình diễn bị dừng",
    failedBody: "Một màn hình không phản hồi. Bấm xem lại để chạy từ đầu.",
  },
} as const;
