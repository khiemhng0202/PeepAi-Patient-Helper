// All copy and timings for the judge page. Button names (in **) must match the
// apps: English ones from apps/mobile/src/i18n.ts, Vietnamese ones from the dashboard.

export type Screen = "phone" | "hospital";

export const SCREEN_NAME: Record<Screen, string> = { phone: "Patient's phone", hospital: "Hospital dashboard" };

export interface Step {
  screen: Screen;
  title: string;
  body: string;
}

export const STEPS: Step[] = [
  { screen: "phone", title: "Open the patient's app", body: "Tap **I am the patient**, then **Use a demo account**." },
  { screen: "hospital", title: "Sign in as the hospital", body: "Press **Đăng nhập** (Sign in). The demo login is already filled in." },
  { screen: "phone", title: "Call for help", body: "Press the red button. It stands in for two bites on the jaw sensor." },
  { screen: "hospital", title: "Accept the alert", body: "Click the red alert, then **Nhận cảnh báo** (Accept). Check what the phone says now." },
  { screen: "hospital", title: "Close the alert", body: "Press **Đóng cảnh báo** (Close), choose **Thử nghiệm** (Test) and confirm." },
];

// Seconds into public/media/peep-ai-introduction.mp4.
export const CHAPTERS: { at: number; title: string; body: string }[] = [
  { at: 28, title: "Create a caregiver account", body: "Pick a language and register." },
  { at: 39, title: "Add your patient", body: "Who they are, where they are and who to contact." },
  { at: 57, title: "Link the patient's phone", body: "Type in the 6-digit code." },
  { at: 66, title: "Call for help", body: "Bite the pattern or press the button." },
  { at: 82, title: "Answer the alert", body: "The patient sees who is coming." },
  { at: 91, title: "If nobody answers", body: "After one minute the hospital is told too." },
  { at: 99, title: "The hospital dashboard", body: "Accept, record an ambulance, close." },
  { at: 111, title: "Ask SmartBot", body: "Ready answers inside the app." },
];

export const MORE: { title: string; steps: string[] }[] = [
  {
    title: "Cancel a false alarm",
    steps: [
      "On the phone, press the red button.",
      "Press **CANCEL (false alarm)** within 10 seconds.",
      "The alert leaves the hospital's open list.",
    ],
  },
  {
    title: "Answer as the caregiver",
    steps: [
      "Call for help on the phone, then tap **Sign out** and confirm.",
      "Tap **I am the caregiver**, then **Use a demo account**.",
      "Tap **On my way** on the open alert. The dashboard marks it as accepted.",
      "Leave **Call 115** alone. It dials the real emergency number.",
    ],
  },
  {
    title: "Set up your own patient",
    steps: [
      "Sign out, tap **I am the caregiver**, then **No account yet? Register**. Make up a name, a 10-digit phone number and a password of at least 8 characters.",
      "Open **Patients**, add a patient and note the 6-digit pairing code.",
      "Sign out, tap **I am the patient** and type in the code.",
    ],
  },
];

export const WORDS: [vi: string, en: string][] = [
  ["Khẩn cấp", "Urgent"],
  ["Đang chờ", "Waiting"],
  ["Hàng đợi", "Alert queue"],
  ["Nhận cảnh báo", "Accept the alert"],
  ["Điều xe cấp cứu", "Record an ambulance"],
  ["Đóng cảnh báo", "Close the alert"],
  ["Cấp cứu thật", "Real emergency"],
  ["Báo giả", "False alarm"],
  ["Thử nghiệm", "Test"],
  ["Bệnh nhân", "Patients"],
  ["Tải lại", "Refresh"],
  ["Thoát", "Sign out"],
];

export const FLOW_NOTES: [title: string, body: string][] = [
  ["Register or sign in", "The caregiver uses a phone number and a password. A session lasts 12 hours."],
  ["Add patient", "The app suggests a bite pattern that suits the patient's profile."],
  ["Pairing code", "Six digits that work once, within 10 minutes. The patient's phone then stays linked for 90 days."],
  ["Bite the pattern", "For example two firm bites, or bite, pause, bite. In this demo the red button stands in for the sensor."],
  ["Pattern detected", "The detector compares the jaw signal with the patient's own pattern."],
  ["Alert created", "If the patient calls again, the count goes up on the same alert."],
  ["Cancel within 10 s", "The alert closes as a false alarm."],
  ["Notify caregiver", "The caregiver is told first. For a high-dependency patient, the hospital is told at the same moment."],
  ["Escalate after 60 s", "For everyone else, the hospital is told if nobody has answered after a minute."],
  ["On my way, or accept", "Either answer stops the timer, and the patient sees who is responding."],
  ["Dispatch a team", "Staff record that a team was sent. PEEP does not call an ambulance by itself."],
  ["Close with an outcome", "Staff choose real emergency, false alarm or test."],
];

export const SYSTEM_NOTES: [title: string, body: string][] = [
  ["Hospital dashboard", "For dispatchers, nurses and doctors. It opens a live connection after sign-in."],
  ["Patient and caregiver app", "One app with two roles. It checks for changes every 3 seconds."],
  ["REST API", "Checks each user's role and limits repeated sign-in and pairing attempts."],
  ["Alert service", "Creates, escalates and closes alerts, and keeps the 10-second and 60-second timers."],
  ["Socket hub", "Sends every alert change to all signed-in dashboards."],
  ["Notifier", "Writes to a log in this version. Phone push with SMS as a fallback is planned."],
  ["Data store", "Kept in memory. The Postgres schema is written but not connected yet."],
  ["@peep/core", "The bite detector, the gesture patterns and the recommender that picks one for each patient."],
];
