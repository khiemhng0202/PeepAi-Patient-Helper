import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Platform } from "react-native";
import Svg, { Circle, Defs, G, Line, LinearGradient, Polygon, Polyline, Rect, Stop, Text } from "react-native-svg";
import { colors } from "./theme";
import type { PatientSignal, SignalEvent } from "./api";

// Mobile port of the dashboard SignalMonitor: the jaw bite-force trace (0..1)
// VNPT AI watches, with the threshold and the bites that formed the match.
// `dark` renders a mint line for the patient's deep-teal card.
const W = 340;
const H = 160;
const PAD = { l: 10, r: 10, t: 14, b: 26 };
const FONT = Platform.OS === "web" ? "system-ui, sans-serif" : undefined;
const X0 = PAD.l;
const X1 = W - PAD.r;
const Y0 = PAD.t;
const Y1 = H - PAD.b;

interface Palette {
  grid: string;
  axis: string;
  thresh: string;
  trace: string;
  hit: string;
  miss: string;
  num: string;
}

export function SignalTrace({ signal, thresholdLabel, dark = false }: { signal: PatientSignal; thresholdLabel: string; dark?: boolean }) {
  const { samples, durationMs, amplitudeThreshold, events, help } = signal;
  const fade = useRef(new Animated.Value(0)).current;

  // Only the live signal moves; hold it still when reduced motion is on.
  useEffect(() => {
    let live = true;
    const show = (reduce: boolean) => {
      if (!live) return;
      if (reduce) fade.setValue(1);
      else Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== "web" }).start();
    };
    fade.setValue(0);
    AccessibilityInfo.isReduceMotionEnabled().then(show, () => show(true));
    return () => {
      live = false;
    };
  }, [fade, signal]);

  const pal: Palette = dark
    ? { grid: "#FFFFFF", axis: colors.onDeepMuted, thresh: colors.care, trace: colors.care, hit: colors.care, miss: colors.onDeepMuted, num: colors.accent }
    : { grid: colors.fg, axis: colors.mutedfg, thresh: colors.accent, trace: colors.mutedfg, hit: colors.accent, miss: colors.mutedfg, num: colors.card };

  const x = (t: number) => X0 + (durationMs ? t / durationMs : 0) * (X1 - X0);
  const y = (v: number) => Y1 - Math.max(0, Math.min(1, v)) * (Y1 - Y0);

  const points = samples.map((s) => `${x(s.t).toFixed(1)},${y(s.v).toFixed(1)}`).join(" ");
  const area = `${X0},${Y1} ${points} ${X1},${Y1}`;
  const matchT = new Set((help.events ?? []).map((e) => e.startT));
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  let biteNo = 0;

  return (
    <Animated.View style={{ width: "100%", aspectRatio: W / H, opacity: fade }}>
      <Svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%">
        <Defs>
          <LinearGradient id={dark ? "fillDark" : "fill"} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.care} stopOpacity={0.3} />
            <Stop offset="1" stopColor={colors.care} stopOpacity={0} />
          </LinearGradient>
        </Defs>

        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <Line key={v} x1={X0} x2={X1} y1={y(v)} y2={y(v)} stroke={pal.grid} strokeOpacity={v === 0 ? 0.3 : 0.1} />
        ))}
        {Array.from({ length: seconds + 1 }, (_, i) => i).map((s) => (
          <G key={s}>
            <Line x1={x(s * 1000)} x2={x(s * 1000)} y1={Y0} y2={Y1} stroke={pal.grid} strokeOpacity={0.08} />
            <Text x={x(s * 1000)} y={H - 7} fill={pal.axis} fontFamily={FONT} fontSize="13" textAnchor="middle">{`${s}s`}</Text>
          </G>
        ))}

        <Line x1={X0} x2={X1} y1={y(amplitudeThreshold)} y2={y(amplitudeThreshold)} stroke={pal.thresh} strokeWidth="1.5" strokeDasharray="5 5" />
        <Text x={X1 - 4} y={y(amplitudeThreshold) - 5} fill={pal.thresh} fontFamily={FONT} fontSize="13" textAnchor="end">{thresholdLabel}</Text>

        <Polygon points={area} fill={`url(#${dark ? "fillDark" : "fill"})`} stroke="none" />
        <Polyline points={points} fill="none" stroke={pal.trace} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />

        {events.map((ev, i) => {
          const hit = matchT.has(ev.startT);
          if (ev.kind === "hold") {
            return (
              <Rect key={i} x={x(ev.startT)} y={Y0} width={Math.max(2, x(ev.endT) - x(ev.startT))} height={Y1 - Y0}
                fill={hit ? pal.hit : pal.grid} fillOpacity={hit ? 0.14 : 0.05} />
            );
          }
          return <Bite key={i} ev={ev} hit={hit} n={hit ? ++biteNo : undefined} x={x} y={y} pal={pal} />;
        })}
      </Svg>
    </Animated.View>
  );
}

function Bite({ ev, hit, n, x, y, pal }: { ev: SignalEvent; hit: boolean; n?: number; x: (t: number) => number; y: (v: number) => number; pal: Palette }) {
  const cx = x((ev.startT + ev.endT) / 2);
  const cy = y(ev.peak);
  const color = hit ? pal.hit : pal.miss;
  return (
    <G>
      <Line x1={cx} x2={cx} y1={cy} y2={Y1} stroke={color} strokeOpacity={hit ? 0.5 : 0.25} />
      <Circle cx={cx} cy={cy} r={hit ? 11 : 5} fill={hit ? color : "none"} stroke={color} strokeWidth={hit ? 0 : 2} />
      {n != null && (
        <Text x={cx} y={cy + 5} fill={pal.num} fontFamily={FONT} fontSize="14" fontWeight="700" textAnchor="middle">{String(n)}</Text>
      )}
    </G>
  );
}
