import { useMemo } from "react";
import type { PatientSignal, SignalEvent } from "./api.ts";

// Live clinical-monitor strip for the jaw bite-force signal, with real numeric
// axes: Y = bite force (normalised 0..1), X = time (seconds ago). The trace
// scrolls in real time like a strip-chart recorder. The samples come from the
// backend /signal endpoint, which is the seam where the real VNPT AI model
// output replaces the simulated signal (no app change needed).
const W = 470;
const H = 215;
const PAD = { l: 38, r: 14, t: 24, b: 32 };
const X0 = PAD.l;
const X1 = W - PAD.r;
const Y0 = PAD.t; // v = 1
const Y1 = H - PAD.b; // v = 0
const SPAN = X1 - X0;
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1];

const reduceMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function SignalMonitor({ signal }: { signal: PatientSignal }) {
  const { samples, durationMs, amplitudeThreshold, events, help } = signal;

  const x = (t: number) => X0 + (durationMs ? t / durationMs : 0) * SPAN;
  const y = (v: number) => Y1 - Math.max(0, Math.min(1, v)) * (Y1 - Y0);

  const { points, area } = useMemo(() => {
    const p = samples.map((s) => `${x(s.t).toFixed(1)},${y(s.v).toFixed(1)}`).join(" ");
    return { points: p, area: `${X0},${Y1} ${p} ${X1},${Y1}` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [samples, durationMs]);

  const matchT = useMemo(() => new Set((help.events ?? []).map((e) => e.startT)), [help]);
  const windowSec = Math.max(1, durationMs / 1000);
  const pxPerSec = SPAN / windowSec;
  const xTicks = Array.from({ length: Math.floor(windowSec) + 1 }, (_, k) => k).filter((k) => X1 - k * pxPerSec >= X0 - 0.5);

  // Text alternative: never rely on the trace colour alone (WCAG 1.4.1).
  const label = `Màn hình theo dõi lực cắn hàm theo thời gian thực. Trục dọc: lực cắn 0 đến 1. Trục ngang: giây trước. Ngưỡng ${amplitudeThreshold.toFixed(
    2,
  )}. ${help.matched ? `Khớp mẫu HELP với ${(help.events ?? []).length} lần cắn vượt ngưỡng.` : "Không khớp mẫu HELP."}`;

  const Tape = () => {
    let biteNo = 0;
    return (
      <g>
        <polygon points={area} fill="url(#fill)" stroke="none" />
        {events.map((ev, i) => {
          const hit = matchT.has(ev.startT);
          if (ev.kind === "hold") {
            return (
              <rect key={i} x={x(ev.startT)} y={Y0} width={Math.max(2, x(ev.endT) - x(ev.startT))} height={Y1 - Y0}
                fill={hit ? "var(--color-accent)" : "var(--color-fg)"} fillOpacity={hit ? 0.14 : 0.05} />
            );
          }
          return <Bite key={i} ev={ev} hit={hit} n={hit ? ++biteNo : undefined} x={x} y={y} />;
        })}
        <polyline points={points} fill="none" stroke="var(--color-care)" strokeWidth="5" strokeOpacity="0.25" strokeLinejoin="round" strokeLinecap="round" filter="url(#glow)" />
        <polyline points={points} fill="none" stroke="var(--color-care)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto w-full max-w-[680px]" role="img" aria-label={label}>
      <defs>
        <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-care)" stopOpacity="0.3" />
          <stop offset="1" stopColor="var(--color-care)" stopOpacity="0" />
        </linearGradient>
        <filter id="glow" x="-5%" y="-40%" width="110%" height="180%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
        <clipPath id="plot">
          <rect x={X0} y={0} width={SPAN} height={Y1} />
        </clipPath>
      </defs>

      {/* header: model + live indicator */}
      <text x={X0 - 28} y={13} fill="var(--color-fg)" fontSize="12" fontWeight="600">VNPT AI · lực cắn hàm</text>
      <circle cx={X1 - 52} cy={9.5} r="3.5" fill="var(--color-care)">
        {!reduceMotion && <animate attributeName="opacity" values="1;0.3;1" dur="1.2s" repeatCount="indefinite" />}
      </circle>
      <text x={X1 - 44} y={13} fill="var(--color-mutedfg)" fontSize="12">trực tiếp</text>

      {/* Y axis: bite force 0..1 */}
      {Y_TICKS.map((v) => (
        <g key={v}>
          <line x1={X0} x2={X1} y1={y(v)} y2={y(v)} stroke="var(--color-fg)" strokeOpacity={v === 0 ? 0.3 : 0.1} />
          <line x1={X0 - 4} x2={X0} y1={y(v)} y2={y(v)} stroke="var(--color-mutedfg)" strokeOpacity="0.6" />
          <text x={X0 - 7} y={y(v) + 4} fill="var(--color-mutedfg)" fontSize="11" textAnchor="end">{v.toFixed(2)}</text>
        </g>
      ))}
      <text transform={`rotate(-90 11 ${(Y0 + Y1) / 2})`} x={11} y={(Y0 + Y1) / 2} fill="var(--color-mutedfg)" fontSize="11" textAnchor="middle">lực cắn (0–1)</text>

      {/* X axis: seconds ago (fixed ruler; the trace flows through it) */}
      <line x1={X0} x2={X1} y1={Y1} y2={Y1} stroke="var(--color-fg)" strokeOpacity="0.3" />
      {xTicks.map((k) => {
        const tx = X1 - k * pxPerSec;
        return (
          <g key={k}>
            <line x1={tx} x2={tx} y1={Y0} y2={Y1} stroke="var(--color-fg)" strokeOpacity="0.06" />
            <line x1={tx} x2={tx} y1={Y1} y2={Y1 + 4} stroke="var(--color-mutedfg)" strokeOpacity="0.6" />
            <text x={tx} y={Y1 + 16} fill="var(--color-mutedfg)" fontSize="11" textAnchor="middle">{k === 0 ? "0" : `-${k}`}</text>
          </g>
        );
      })}
      <text x={(X0 + X1) / 2} y={H - 3} fill="var(--color-mutedfg)" fontSize="11" textAnchor="middle">thời gian (giây trước)</text>

      {/* scrolling signal, clipped to the plot area */}
      <g clipPath="url(#plot)">
        <g>
          {!reduceMotion && (
            <animateTransform attributeName="transform" attributeType="XML" type="translate" from="0 0" to={`${-SPAN} 0`} dur={`${windowSec}s`} repeatCount="indefinite" />
          )}
          <Tape />
          <g transform={`translate(${SPAN} 0)`}>
            <Tape />
          </g>
        </g>
      </g>

      {/* detection threshold with its numeric value */}
      <line x1={X0} x2={X1} y1={y(amplitudeThreshold)} y2={y(amplitudeThreshold)} stroke="var(--color-accent)" strokeWidth="1.5" strokeDasharray="5 5" />
      <text x={X1 - 3} y={y(amplitudeThreshold) - 5} fill="var(--color-accent)" fontSize="12" textAnchor="end">ngưỡng {amplitudeThreshold.toFixed(2)}</text>

      {/* live edge cursor */}
      <line x1={X1} x2={X1} y1={Y0} y2={Y1} stroke="var(--color-care)" strokeOpacity="0.85" strokeWidth="1.5" />
    </svg>
  );
}

function Bite({ ev, hit, n, x, y }: { ev: SignalEvent; hit: boolean; n?: number; x: (t: number) => number; y: (v: number) => number }) {
  const cx = x((ev.startT + ev.endT) / 2);
  const cy = y(ev.peak);
  const color = hit ? "var(--color-accent)" : "var(--color-mutedfg)";
  return (
    <g>
      <line x1={cx} x2={cx} y1={cy} y2={Y1} stroke={color} strokeOpacity={hit ? 0.5 : 0.25} />
      <circle cx={cx} cy={cy} r={hit ? 11 : 5} fill={hit ? color : "none"} stroke={color} strokeWidth={hit ? 0 : 2} />
      {n != null && (
        <text x={cx} y={cy + 5} fill="var(--color-card)" fontSize="14" fontWeight="700" textAnchor="middle">{n}</text>
      )}
    </g>
  );
}
