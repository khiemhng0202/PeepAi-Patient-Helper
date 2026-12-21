import { useState } from "react";
import { useSimulatedEeg, type EegChannel, type EegContact, type EegFeed, type EegFrame } from "./eeg.ts";
import { hms } from "./labels.ts";
import { Button, Chip, ErrorNote, type IconName, type Tone } from "./ui.tsx";

/** Swap useSimulatedEeg for the real feed here once the backend has one. */
export function EegSection() {
  return <EegMonitor feed={useSimulatedEeg()} />;
}

const SCALES = [25, 50, 100]; // microvolts from the middle line to the edge
const CONTACT: Record<EegContact, { text: string; tone: Tone; icon: IconName }> = {
  good: { text: "Tiếp xúc tốt", tone: "ok", icon: "check" },
  poor: { text: "Tiếp xúc kém", tone: "warn", icon: "alert" },
  off: { text: "Mất tiếp xúc", tone: "danger", icon: "offline" },
};

/** Raw EEG traces. Shows the signal only: no reading, score or diagnosis is derived from it. */
export function EegMonitor({ feed }: { feed: EegFeed }) {
  // Moving content starts still for people who ask for reduced motion.
  const [frozen, setFrozen] = useState<EegFrame | null>(() =>
    matchMedia("(prefers-reduced-motion: reduce)").matches ? feed.frame : null,
  );
  const [scale, setScale] = useState(50);
  const { state } = feed;
  const frame = frozen ?? feed.frame;
  const seconds = frame?.channels.length ? Math.round(Math.max(...frame.channels.map((c) => c.samples.length)) / frame.sampleRateHz) : 0;

  return (
    <section className="mt-6 rounded-xl border border-dashed border-control bg-card p-4" aria-labelledby="eeg-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="eeg-title" className="text-lg font-semibold">Điện não đồ (EEG)</h3>
        {frame?.simulated && <Chip tone="brand">Mô phỏng</Chip>}
      </div>
      <p className="mt-1">
        {frame?.simulated && "Tín hiệu do máy tạo, chưa nối cảm biến thật. "}
        Chỉ để xem tín hiệu, không dùng để chẩn đoán và chưa tạo cảnh báo.
      </p>

      {state === "error" && <div className="mt-4"><ErrorNote>Không tải được tín hiệu EEG. Vẫn xử lý cảnh báo như bình thường.</ErrorNote></div>}
      {state === "offline" && (
        <div className="mt-4">
          <ErrorNote tone="warn">Cảm biến EEG mất kết nối.{frame ? ` Hình dưới đây dừng ở ${hms(frame.at)}.` : ""}</ErrorNote>
        </div>
      )}
      {state === "loading" && !frame && <p className="mt-4 grid h-40 place-items-center rounded-xl border border-border bg-bg text-center text-mutedfg" role="status">Đang chờ tín hiệu EEG…</p>}

      {frame && state !== "error" && (
        <>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
            <fieldset className="min-w-0">
              <legend className="mb-1 text-sm text-mutedfg">Thang đo (µV)</legend>
              <div className="flex max-w-full flex-wrap gap-1.5">
                {SCALES.map((v) => (
                  <label key={v} className="tnum relative grid min-h-12 min-w-14 cursor-pointer place-items-center rounded-lg border border-control bg-card px-2 font-semibold hover:bg-raised has-checked:border-accent has-checked:bg-accent has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
                    <input type="radio" name="eeg-scale" className="absolute inset-0 cursor-pointer opacity-0" checked={scale === v} onChange={() => setScale(v)} aria-label={`Cộng trừ ${v} micrôvôn`} />
                    ±{v}
                  </label>
                ))}
              </div>
            </fieldset>
            {state === "live" && <Button onClick={() => setFrozen(frozen ? null : frame)}>{frozen ? "Chạy tiếp" : "Dừng hình"}</Button>}
          </div>

          <div className="@container mt-3 rounded-xl border border-border bg-bg p-3">
            <ul className="space-y-3">
              {frame.channels.map((c) => <Channel key={c.name} channel={c} scale={scale} seconds={seconds} />)}
            </ul>
            <div className="tnum mt-1.5 flex justify-between text-sm text-mutedfg @md:pl-36" aria-hidden>
              <span>−{seconds} giây</span>
              <span>{frozen || state === "offline" ? hms(frame.at) : "Bây giờ"}</span>
            </div>
          </div>
          {frozen && state === "live" && <p className="mt-2 text-mutedfg" role="status">Đang dừng hình lúc {hms(frozen.at)}. Tín hiệu mới vẫn đang đến.</p>}
        </>
      )}
    </section>
  );
}

const H = 56;

function Channel({ channel, scale, seconds }: { channel: EegChannel; scale: number; seconds: number }) {
  const { name, contact, samples } = channel;
  const c = CONTACT[contact];
  const y = (v: number) => H / 2 - Math.max(-1, Math.min(1, v / scale)) * (H / 2 - 2);
  const points = samples.map((v, i) => `${((i / Math.max(1, samples.length - 1)) * 1000).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <li className="@md:flex @md:items-center">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 @md:mb-0 @md:w-36 @md:shrink-0 @md:flex-col @md:items-start">
        <span className="font-semibold">{name}</span>
        <Chip tone={c.tone} icon={c.icon}>{c.text}</Chip>
      </div>
      {contact === "off" ? (
        // Never draw a flat line for a loose electrode: it could be read as a flat EEG.
        <p className="grid min-h-14 flex-1 place-items-center rounded-lg border border-dashed border-control px-2 text-center text-sm text-mutedfg">Không có tín hiệu. Kiểm tra điện cực.</p>
      ) : (
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" className="block h-14 w-full min-w-0 flex-1" role="img" aria-label={`Tín hiệu kênh ${name} trong ${seconds} giây gần nhất`}>
          {Array.from({ length: seconds + 1 }, (_, s) => (
            <line key={s} x1={(s / seconds) * 1000} x2={(s / seconds) * 1000} y1="0" y2={H} stroke="var(--color-fg)" strokeOpacity="0.1" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2="1000" y1={H / 2} y2={H / 2} stroke="var(--color-fg)" strokeOpacity="0.2" vectorEffect="non-scaling-stroke" />
          <polyline points={points} fill="none" stroke={contact === "poor" ? "var(--color-warn)" : "var(--color-accent)"} strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </li>
  );
}
