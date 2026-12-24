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

type Area = [left: number, top: number, width: number, height: number]; // percent of the picture

export interface TourScreen {
  src: string;
  alt: string;
  caption: string;
  ring?: { at: Area; label?: string; round?: boolean };
  small?: { src: string; w: number; h: number; ring: Area }; // a closer crop for phones
  wide?: boolean;
  extra?: boolean; // left out on phones, where only one screen fits
}

const shot = (name: string) => `/media/tour/${name}.webp`;

export const TOUR: { title: string; body: string; screens: TourScreen[] }[] = [
  {
    title: "Create a caregiver account",
    body: "A family member opens the app, picks English or Vietnamese, and registers with a phone number.",
    screens: [{ src: shot("register"), caption: "Caregiver's phone", alt: "The Register form with a name, phone number and password filled in.", ring: { at: [4.1, 65.4, 91.8, 7.8] } }],
  },
  {
    title: "Add the patient",
    body: "Three short forms ask who they are, where they are and how their jaw moves. The app then suggests a bite pattern to suit them.",
    screens: [
      { src: shot("add"), caption: "Caregiver's phone", extra: true, alt: "The last form, asking about involuntary jaw movement and conditions." },
      { src: shot("code"), caption: "The suggested pattern", alt: "Mrs. Hoa's page. The suggested pattern is Bite twice, pending a doctor or nurse.", ring: { at: [4.1, 17.9, 91.8, 25] } },
    ],
  },
  {
    title: "Link the patient's phone",
    body: "The caregiver's app shows a 6-digit code. Type it in once on the patient's phone and it stays linked for 90 days.",
    screens: [
      { src: shot("code"), caption: "Caregiver's phone", extra: true, alt: "Mrs. Hoa's page with a 6-digit pairing code.", ring: { at: [4.1, 45.2, 91.8, 21.6] } },
      { src: shot("pair"), caption: "Patient's phone", alt: "The same 6-digit code typed in on the patient's phone.", ring: { at: [4.1, 32.3, 91.8, 9.4] } },
    ],
  },
  {
    title: "Call for help",
    body: "The patient bites the pattern or presses the red button. A wrong call can be cancelled within 10 seconds.",
    screens: [
      { src: shot("call"), caption: "Patient's phone", alt: "The patient's screen with a large red Call for help button.", ring: { at: [19.2, 25.1, 61.5, 33.3], round: true } },
      { src: shot("sent"), caption: "After the call", extra: true, alt: "The screen says SENT and offers a cancel button for 10 seconds. The jaw signal shows two bites." },
    ],
  },
  {
    title: "Answer the alert",
    body: "The caregiver taps On my way, and the patient's screen shows who is coming.",
    screens: [
      { src: shot("answer"), caption: "Caregiver's phone", alt: "An open alert for Mrs. Hoa with an On my way button. The hospital will be alerted in 58 seconds.", ring: { at: [8.7, 52.2, 82.6, 8.3] } },
      { src: shot("coming"), caption: "Patient's phone", extra: true, alt: "The patient's screen says Linh is on the way." },
    ],
  },
  {
    title: "If nobody answers, the hospital steps in",
    body: "After one minute the alert turns red on the hospital dashboard. Staff accept it, can record an ambulance, and close it with an outcome. High-dependency patients reach the hospital at once.",
    screens: [
      {
        src: shot("hospital"),
        caption: "Hospital dashboard",
        wide: true,
        alt: "The hospital dashboard with an urgent alert for Mrs. Hoa that has waited 1 minute 3 seconds.",
        ring: { at: [68.4, 39.7, 29.9, 7.5], label: "Accept the alert" },
        small: { src: shot("hospital-small"), w: 800, h: 730, ring: [5.2, 63.8, 89.7, 15.4] },
      },
    ],
  },
  {
    title: "Ask SmartBot",
    body: "Patients and caregivers can tap a question at any time and get a ready answer, such as who is coming.",
    screens: [{ src: shot("smartbot"), caption: "Patient's phone", alt: "SmartBot answers the question Who is coming to help me? with Linh is on the way.", ring: { at: [4.1, 49.7, 69.5, 6.3] } }],
  },
];
