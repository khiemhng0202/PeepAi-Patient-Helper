import { useEffect, useMemo, useRef } from "react";
import type { PatientSignal, SignalEvent } from "./api.ts";

// Clinical-monitor strip for the jaw bite-force signal (0..1). Not literally EEG:
// it is the sensor trace VNPT AI watches, with the deliberate bites that formed
// the HELP match marked. Drawn by hand in SVG so it adds no dependency.
const W = 760;
const H = 230;
const PAD = { l: 10, r: 10, t: 14, b: 26 };
const X0 = PAD.l;
const X1 = W - PAD.r;
const Y0 = PAD.t; // v = 1
const Y1 = H - PAD.b; // v = 0

export function SignalMonitor({ signal }: { signal: PatientSignal }) {
  const { samples, durationMs, amplitudeThreshold, events, help } = signal;
  const traceRef = useRef<SVGPolylineElement>(null);

  const x = (t: number) => X0 + (durationMs ? t / durationMs : 0) * (X1 - X0);
  const y = (v: number) => Y1 - Math.max(0, Math.min(1, v)) * (Y1 - Y0);

  const points = useMemo(
    () => samples.map((s) => `${x(s.t).toFixed(1)},${y(s.v).toFixed(1)}`).join(" "),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [samples, durationMs],
  );
  const area = `${X0},${Y1} ${points} ${X1},${Y1}`;

  // Draw the trace in once on mount; reduced-motion CSS skips straight to full.
  useEffect(() => {
    const el = traceRef.current;
    const len = el?.getTotalLength?.();
    if (el && len) el.style.setProperty("--trace-len", String(Math.ceil(len)));
  }, [points]);

  const matchT = useMemo(() => new Set((help.events ?? []).map((e) => e.startT)), [help]);
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  let biteNo = 0;

  // Text alternative: never rely on the trace colour alone (WCAG 1.4.1).
  const label = `Tín hiệu cảm biến hàm: ${events.length} sự kiện phát hiện, ${
    help.matched ? `khớp mẫu HELP với ${(help.events ?? []).length} lần cắn vượt ngưỡng` : "không khớp mẫu HELP"
  }.`;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block w-full"
      style={{ height: "clamp(150px, 26vh, 220px)" }}
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id="trace" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--color-accent)" />
          <stop offset="1" stopColor="var(--color-accenth)" />
        </linearGradient>
        <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* monitor grid */}
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <line key={v} x1={X0} x2={X1} y1={y(v)} y2={y(v)} stroke="var(--color-fg)" strokeOpacity={v === 0 ? 0.16 : 0.06} />
      ))}
      {Array.from({ length: seconds + 1 }, (_, i) => i).map((s) => (
        <g key={s}>
          <line x1={x(s * 1000)} x2={x(s * 1000)} y1={Y0} y2={Y1} stroke="var(--color-fg)" strokeOpacity={0.05} />
          <text x={x(s * 1000)} y={H - 7} fill="var(--color-mutedfg)" fontSize="13" textAnchor="middle">{s}s</text>
        </g>
      ))}

      {/* detection threshold */}
      <line x1={X0} x2={X1} y1={y(amplitudeThreshold)} y2={y(amplitudeThreshold)} stroke="var(--color-warn)" strokeWidth="1.5" strokeDasharray="5 5" strokeOpacity="0.7" />
      <text x={X1 - 4} y={y(amplitudeThreshold) - 5} fill="var(--color-warn)" fontSize="13" textAnchor="end" opacity="0.85">ngưỡng cắn</text>

      {/* detected events: bands + peak markers */}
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

      {/* signal */}
      <polyline points={area} fill="url(#fill)" stroke="none" />
      <polyline ref={traceRef} className="trace-draw" points={points} fill="none" stroke="url(#trace)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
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
      <circle cx={cx} cy={cy} r={hit ? 13 : 5} fill={hit ? color : "none"} stroke={color} strokeWidth={hit ? 0 : 2} />
      {n != null && (
        <text x={cx} y={cy + 5} fill="var(--color-bg)" fontSize="16" fontWeight="700" textAnchor="middle">{n}</text>
      )}
    </g>
  );
}
