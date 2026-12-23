import { useEffect, useRef, useState } from "react";
import { API_URL, ackAlert, arriveAlert, listAlerts, login, resolveAlert } from "./api.ts";
import { isOpen } from "./labels.ts";
import { Button, Chip, ErrorNote, Logo } from "./ui.tsx";

// Presentation page (?trinh-dien): the real patient app, caregiver app and dashboard side by
// side, driven through the same API a person would use. Synthetic patient, demo accounts only.

/** Where the phone app is hosted; without it there is nothing to show. */
export const APP_URL: string | undefined = import.meta.env.VITE_APP_URL;
const PATIENT = "p-ward-204";

type Who = "patient" | "caregiver" | "board";
interface Tokens {
  pat: string;
  care: string;
  disp: string;
}
interface Step {
  who: Who[];
  title: string;
  text: string;
  seconds: number;
  run?: (t: Tokens) => Promise<unknown>;
}

const post = async (path: string, token: string, body?: object) => {
  const res = await fetch(`${API_URL}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(String(res.status));
};
const openCall = async (t: Tokens) => (await listAlerts(t.disp)).find((a) => a.patientId === PATIENT && isOpen(a));
const onCall = (fn: (t: Tokens, id: string) => Promise<unknown>) => async (t: Tokens) => {
  const a = await openCall(t);
  if (!a) throw new Error("no open call");
  await fn(t, a.id);
};
const close = async (t: Tokens) => {
  const a = await openCall(t);
  if (a) await resolveAlert(t.disp, a.id, "test");
};

const STEPS: Step[] = [
  { who: ["patient"], title: "Bà A không nói, không cử động tay được", text: "Bà Nguyễn Thị A bị đột quỵ, nằm phòng 204. Cảm biến hàm chờ đúng kiểu cắn riêng của bà.", seconds: 14, run: close },
  { who: ["patient", "caregiver", "board"], title: "Bà cắn hai lần", text: "PEEP nhận ra tín hiệu gọi cứu và báo cùng lúc cho người chăm và bệnh viện.", seconds: 16, run: (t) => post(`/patients/${PATIENT}/simulate`, t.pat, { scenario: "help" }) },
  { who: ["patient", "board"], title: "Bà chọn: khó thở", text: "Ca nguy hiểm lên đầu danh sách và có chuông riêng. Ai cũng biết cần gì trước khi tới.", seconds: 16, run: (t) => post(`/patients/${PATIENT}/need`, t.pat, { need: "breath" }) },
  { who: ["caregiver", "patient"], title: "Người chăm bấm “Tôi đang đến”", text: "Bà A biết ai đang tới. Đồng hồ bắt đầu đếm: chưa tới thì máy báo lại.", seconds: 16, run: onCall((t, id) => ackAlert(t.care, id)) },
  { who: ["patient", "caregiver", "board"], title: "Chưa ai tới, bà gọi lại", text: "Có người nhận chưa có nghĩa là có người tới. PEEP báo động lại cho cả hai bên.", seconds: 18, run: (t) => post(`/patients/${PATIENT}/help`, t.pat) },
  { who: ["caregiver", "patient", "board"], title: "Người chăm bấm “Tôi đã tới”", text: "Lúc này chuông mới dừng. Cả ba màn hình đều thấy đã có người bên cạnh bà.", seconds: 16, run: onCall((t, id) => arriveAlert(t.care, id)) },
  { who: ["board"], title: "Bệnh viện đóng ca", text: "Từng mốc giờ được lưu để bàn giao ca sau. PEEP không chẩn đoán và không thay thế số 115.", seconds: 16, run: close },
];

function Frame({ label, src, w, box, on }: { label: string; src: string; w: number; box: { w: number; h: number }; on: boolean }) {
  const scale = box.w / w;
  return (
    <figure className="shrink-0" style={{ width: box.w }}>
      <figcaption className={`mb-1.5 text-center text-base font-semibold ${on ? "text-accent" : "text-mutedfg"}`}>{label}</figcaption>
      <div className={`overflow-hidden rounded-2xl border-4 bg-card transition-colors duration-300 ${on ? "border-accent" : "border-border"}`} style={{ width: box.w, height: box.h }}>
        <iframe title={label} src={src} allow="autoplay" style={{ width: w, height: box.h / scale, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }} />
      </div>
    </figure>
  );
}

function useWindow() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const f = () => setSize(read());
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return size;
}

export function DemoStage() {
  const { w, h } = useWindow();
  const tokens = useRef<Tokens | null>(null);
  const [at, setAt] = useState(-1); // -1: not started
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [left, setLeft] = useState(0);
  const [failed, setFailed] = useState(false);
  const step = STEPS[at];
  const last = at === STEPS.length - 1;

  async function go(i: number) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const t: Tokens = tokens.current ?? (await Promise.all(["pat1", "care1", "disp1"].map((u) => login(u, "pw"))).then(([p, c, d]) => ({ pat: p!.token, care: c!.token, disp: d!.token })));
      tokens.current = t;
      await STEPS[i]!.run?.(t);
      setAt(i);
      setLeft(STEPS[i]!.seconds);
    } catch {
      tokens.current = null; // the server may have restarted: sign in again
      setFailed(true);
      setPaused(true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (at < 0 || paused || busy || (last && left <= 0)) return;
    const id = setTimeout(() => (left > 1 || last ? setLeft((v) => v - 1) : void go(at + 1)), 1000);
    return () => clearTimeout(id);
  }, [at, left, paused, busy]);

  if (!APP_URL) return <main className="p-8 text-lg">Chưa có địa chỉ app điện thoại (VITE_APP_URL) nên chưa trình diễn được.</main>;

  // Phones keep their shape; the board takes what is left. Narrow screens scroll sideways.
  const height = Math.max(420, h - 268);
  const phone = { w: Math.round((height * 390) / 844), h: height };
  const board = { w: Math.max(560, w - 2 * phone.w - 80), h: height };
  const on = (x: Who) => !!step?.who.includes(x);
  return (
    <main className="flex min-h-full flex-col gap-3 px-5 py-4">
      <header className="flex flex-wrap items-center gap-3">
        <Logo />
        <h1 className="font-title text-3xl leading-none tracking-wide">PEEP AI</h1>
        <Chip>Mô phỏng: bệnh nhân và tín hiệu đều là dữ liệu mẫu</Chip>
        <a href={location.pathname} className="focus-ring ml-auto inline-flex min-h-12 items-center rounded-lg px-3 font-semibold text-accent underline">Thoát trình diễn</a>
      </header>
      <div className="flex gap-5 overflow-x-auto">
        <Frame label="Điện thoại bệnh nhân" src={`${APP_URL}/?demo=patient`} w={390} box={phone} on={on("patient")} />
        <Frame label="Điện thoại người chăm" src={`${APP_URL}/?demo=caregiver`} w={390} box={phone} on={on("caregiver")} />
        <Frame label="Bảng điều phối bệnh viện" src={`${location.pathname}?demo=dispatch`} w={1280} box={board} on={on("board")} />
      </div>
      <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-border bg-card px-6 py-4" aria-label="Lời dẫn">
        <div className="min-w-0 flex-1 basis-96" aria-live="polite">
          <h2 className="text-2xl font-bold">{step ? step.title : "Một ca gọi cứu, từ lúc cắn đến lúc có người tới"}</h2>
          <p className="mt-1 text-lg leading-snug">{step ? step.text : "Bấm Bắt đầu. Cuộc gọi đang mở của bà Nguyễn Thị A sẽ được đóng để chạy lại từ đầu."}</p>
          {step && <p className="tnum mt-1 text-base text-mutedfg">Bước {at + 1}/{STEPS.length}{last ? "" : paused ? ", đang dừng" : `, bước sau trong ${left} giây`}</p>}
        </div>
        <div className="flex flex-wrap gap-3">
          {at < 0 || last ? (
            <Button variant="primary" busy={busy} disabled={busy} className="min-h-14 px-8 text-lg" onClick={() => (setPaused(false), void go(0))}>{last ? "Chạy lại" : "Bắt đầu"}</Button>
          ) : (
            <>
              <Button className="min-h-14 min-w-32" onClick={() => setPaused((v) => !v)}>{paused ? "Chạy tiếp" : "Tạm dừng"}</Button>
              <Button variant="primary" busy={busy} disabled={busy} className="min-h-14 min-w-32" onClick={() => void go(at + 1)}>Bước sau</Button>
            </>
          )}
        </div>
        {failed && <div className="w-full"><ErrorNote>Bước này chưa chạy được. Kiểm tra máy chủ rồi bấm lại.</ErrorNote></div>}
      </section>
    </main>
  );
}
