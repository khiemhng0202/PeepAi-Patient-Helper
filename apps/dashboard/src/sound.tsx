import { useEffect, useRef, useState } from "react";
import type { Alert, PatientProfile } from "@peep/types";
import { NEED_VI, isOpen, isUrgent, patientLocation } from "./labels.ts";
import type { BoardEvent } from "./overview.tsx";
import { Icon } from "./ui.tsx";

// Sound for the board, so a call is not missed by someone who is not looking at
// the screen. A short chime, and optionally the call read aloud in Vietnamese
// with the browser's own voice (on the device; nothing is sent anywhere). A
// hosted voice such as VNPT SmartVoice can replace speak() later.

interface Prefs {
  chime: boolean;
  speak: boolean;
}

const KEY = "peep.sound";
const REMIND_MS = 60_000;

function load(): Prefs {
  try {
    return { chime: true, speak: false, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { chime: true, speak: false };
  }
}

let ctx: AudioContext | null = null;
function chime(urgent: boolean) {
  try {
    ctx ??= new AudioContext();
    const t0 = ctx.currentTime;
    // Two falling tones; urgent plays the pair twice. Calm, not a siren.
    const notes = urgent ? [880, 660, 880, 660] : [660, 520];
    notes.forEach((hz, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.frequency.value = hz;
      const at = t0 + i * 0.2;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
      o.connect(g).connect(ctx!.destination);
      o.start(at);
      o.stop(at + 0.2);
    });
  } catch {
    /* no audio on this device */
  }
}

function viVoice(): SpeechSynthesisVoice | null {
  if (!("speechSynthesis" in window)) return null;
  return speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("vi")) ?? null;
}

export function speak(text: string) {
  const voice = viVoice();
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  speechSynthesis.speak(u);
}

/** The sentence read aloud for an event, or null when the event is not a call. */
export function spokenText(e: BoardEvent, patient?: PatientProfile): string | null {
  const name = patient?.displayName ?? "Một bệnh nhân";
  const where = patientLocation(patient);
  const need = e.alert?.need ? ` Cần: ${NEED_VI[e.alert.need].toLowerCase()}.` : "";
  if (e.type === "alert_created") return `${where ? where + ". " : ""}${name} gọi cứu.${need}`;
  if (e.type === "alert_escalated") return `${name} chưa có ai nhận. Cảnh báo đã chuyển lên bệnh viện.`;
  if (e.type === "alert_updated" && e.alert?.need && e.alert.needAt === e.at) return `${name} báo:${need}`;
  if (e.type === "alert_updated") return `${name} gọi thêm lần nữa.`;
  return null;
}

/**
 * Returns a function for socket events, and a control for the top bar. Repeats
 * the chime every minute while an urgent call has nobody on it.
 */
export function useBoardSound(alerts: Alert[], patients: Record<string, PatientProfile>) {
  const [prefs, setPrefs] = useState(load);
  const [hasVoice, setHasVoice] = useState(() => viVoice() != null);
  const ref = useRef({ prefs, patients });
  ref.current = { prefs, patients };

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      /* private mode */
    }
  }, [prefs]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const update = () => setHasVoice(viVoice() != null);
    speechSynthesis.addEventListener("voiceschanged", update);
    return () => speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);

  const unanswered = alerts.some((a) => isOpen(a) && a.acknowledgedAt == null && isUrgent(a, patients[a.patientId]));
  useEffect(() => {
    if (!unanswered || !prefs.chime) return;
    const id = setInterval(() => chime(true), REMIND_MS);
    return () => clearInterval(id);
  }, [unanswered, prefs.chime]);

  function onEvent(e: BoardEvent) {
    const { prefs, patients } = ref.current;
    const patient = patients[e.patientId];
    const text = spokenText(e, patient);
    if (!text) return;
    const urgent = e.type === "alert_escalated" || (e.alert ? isUrgent(e.alert, patient) : false);
    if (prefs.chime) chime(urgent);
    if (prefs.speak) speak(text);
  }

  const control = <SoundMenu prefs={prefs} hasVoice={hasVoice} onChange={setPrefs} />;
  return { onEvent, control };
}

function SoundMenu({ prefs, hasVoice, onChange }: { prefs: Prefs; hasVoice: boolean; onChange: (p: Prefs) => void }) {
  const [open, setOpen] = useState(false);
  const on = prefs.chime || prefs.speak;
  const row = "focus-ring flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-raised disabled:cursor-not-allowed disabled:opacity-60";
  const mark = (v: boolean) => (
    <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded border-2 ${v ? "border-accent bg-accent text-white" : "border-control"}`}>
      {v && <Icon name="check" className="h-4 w-4" />}
    </span>
  );
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [open]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="focus-ring inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-lg border border-control bg-card px-3 font-semibold hover:bg-raised max-md:px-0"
      >
        <Icon name={on ? "bell" : "bellOff"} />
        <span className="max-md:sr-only">Âm báo{on ? "" : ": tắt"}</span>
      </button>
      {open && (
        <div className="fixed inset-x-4 top-20 z-30 rounded-xl border border-border bg-card p-2 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
          <button type="button" aria-pressed={prefs.chime} className={row} onClick={() => onChange({ ...prefs, chime: !prefs.chime })}>
            {mark(prefs.chime)}
            <span className="min-w-0">Chuông khi có cảnh báo<span className="block text-sm text-mutedfg">Nhắc lại mỗi phút nếu ca khẩn chưa ai nhận.</span></span>
          </button>
          <button type="button" aria-pressed={prefs.speak && hasVoice} disabled={!hasVoice} className={row} onClick={() => onChange({ ...prefs, speak: !prefs.speak })}>
            {mark(prefs.speak && hasVoice)}
            <span className="min-w-0">
              Đọc to bằng tiếng Việt
              <span className="block text-sm text-mutedfg">{hasVoice ? "Dùng giọng có sẵn trên máy này, không gửi đi đâu." : "Máy này chưa có giọng tiếng Việt."}</span>
            </span>
          </button>
          <button
            type="button"
            className="focus-ring mt-1 min-h-12 w-full rounded-lg border border-control px-3 font-semibold hover:bg-raised"
            onClick={() => {
              if (prefs.chime) chime(true);
              if (prefs.speak && hasVoice) speak("Phòng 204, khoa 3. Bệnh nhân thử nghiệm gọi cứu.");
            }}
          >
            Nghe thử
          </button>
        </div>
      )}
    </div>
  );
}
