import { useId, type ReactNode } from "react";

// The two project diagrams, redrawn from docs/workflow.html and
// docs/architecture.html. Facts follow apps/backend/src/domain/alert-service.ts.

type Tone = "main" | "urgent" | "quiet";
type Pt = [x: number, y: number];

interface Box {
  x: number; // centre
  y: number;
  lines: string[];
  sub?: string[];
  standIn?: boolean; // simulated or temporary in this prototype
}
interface Link {
  via: Pt[];
  tone?: Tone;
  label?: string[];
  at?: Pt;
  anchor?: "start" | "middle" | "end";
}
interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  titleAt?: Pt;
}

const STROKE: Record<Tone, string> = { main: "var(--color-accent)", urgent: "var(--color-danger)", quiet: "var(--color-control)" };

/** A right-angled path with rounded corners. */
function route(pts: Pt[], r = 10): string {
  let d = `M${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1]!;
    const [x, y] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    const k = Math.min(r, (Math.abs(x - px) + Math.abs(y - py)) / 2, (Math.abs(nx - x) + Math.abs(ny - y)) / 2);
    d += `L${x - Math.sign(x - px) * k} ${y - Math.sign(y - py) * k}Q${x} ${y} ${x + Math.sign(nx - x) * k} ${y + Math.sign(ny - y) * k}`;
  }
  const [ex, ey] = pts[pts.length - 1]!;
  return `${d}L${ex} ${ey}`;
}

function Diagram({ w, h, box, areas, boxes, links, label, children }: { w: number; h: number; box: { w: number; h: number }; areas: Area[]; boxes: Box[]; links: Link[]; label: string; children?: ReactNode }) {
  const id = useId();
  return (
    <div className="focus-ring mt-5 overflow-x-auto rounded-2xl border border-border bg-white" tabIndex={0} role="region" aria-label={`${label} (scrolls sideways on small screens)`}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="block w-full min-w-[1120px]" fontFamily="var(--font-sans)">
        <defs>
          {(Object.keys(STROKE) as Tone[]).map((t) => (
            <marker key={t} id={`${id}${t}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
              <path d="M0 0L10 5L0 10Z" fill={STROKE[t]} />
            </marker>
          ))}
        </defs>
        {areas.map((a) => (
          <g key={a.title}>
            <rect x={a.x} y={a.y} width={a.w} height={a.h} rx="12" fill="#eef7f5" />
            <text x={a.titleAt?.[0] ?? a.x + 14} y={a.titleAt?.[1] ?? a.y + 23} fontSize="14" fontWeight="600" fill="var(--color-accent)">
              {a.title.split("\n").map((l, i) => (
                <tspan key={l} x={a.titleAt?.[0] ?? a.x + 14} dy={i ? 18 : 0}>{l}</tspan>
              ))}
            </text>
          </g>
        ))}
        {children}
        {links.map((l, i) => (
          <path key={i} d={route(l.via)} fill="none" stroke={STROKE[l.tone ?? "main"]} strokeWidth="1.75" markerEnd={`url(#${id}${l.tone ?? "main"})`} />
        ))}
        {links.map((l, i) =>
          l.label && l.at ? (
            <text key={i} x={l.at[0]} y={l.at[1]} textAnchor={l.anchor ?? "middle"} fontSize="13" fontWeight="500" fill={l.tone === "urgent" ? "var(--color-danger)" : "var(--color-mutedfg)"}>
              {l.label.map((t, j) => (
                <tspan key={t} x={l.at![0]} dy={j ? 16 : 0}>{t}</tspan>
              ))}
            </text>
          ) : null,
        )}
        {boxes.map((b) => {
          const sub = b.sub ?? [];
          const height = b.lines.length * 18 + sub.length * 17;
          const top = b.y - height / 2 + 14;
          return (
            <g key={b.lines.join(" ")}>
              <rect
                x={b.x - box.w / 2}
                y={b.y - box.h / 2}
                width={box.w}
                height={box.h}
                rx="9"
                fill="#ffffff"
                stroke="var(--color-accent)"
                strokeWidth="1.5"
                strokeDasharray={b.standIn ? "5 4" : undefined}
              />
              <text textAnchor="middle" fontSize="14.5" fontWeight="600" fill="var(--color-fg)">
                {b.lines.map((t, i) => (
                  <tspan key={t} x={b.x} y={top + i * 18}>{t}</tspan>
                ))}
              </text>
              <text textAnchor="middle" fontSize="13" fill="var(--color-mutedfg)">
                {sub.map((t, i) => (
                  <tspan key={t} x={b.x} y={top + b.lines.length * 18 + i * 17}>{t}</tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ---------- one call, from pairing to response ----------

const COL = (i: number) => 202 + i * 134;
const ROW = [104, 228, 352, 476] as const;
const F = { w: 110, h: 56 };
const L = (i: number) => COL(i) - F.w / 2;
const R = (i: number) => COL(i) + F.w / 2;
const T = (r: number) => ROW[r]! - F.h / 2;
const B = (r: number) => ROW[r]! + F.h / 2;
const across = (a: number, b: number, r: number): Pt[] => [[R(a), ROW[r]!], [L(b), ROW[r]!]];

const LANES: Area[] = ["Patient's\nphone", "Caregiver's\nphone", "PEEP\nserver", "Hospital\ndashboard"].map((title, i) => ({
  x: 12, y: ROW[i]! - 57, w: 1326, h: 114, title, titleAt: [28, ROW[i]! - 4],
}));

const FLOW: Box[] = [
  { x: COL(0), y: ROW[1], lines: ["Register", "or sign in"] },
  { x: COL(1), y: ROW[1], lines: ["Add", "patient"] },
  { x: COL(2), y: ROW[1], lines: ["Make", "pairing code"] },
  { x: COL(2), y: ROW[0], lines: ["Enter", "pairing code"] },
  { x: COL(2), y: ROW[2], lines: ["Check", "the code"] },
  { x: COL(3), y: ROW[0], lines: ["Bite the", "pattern"], standIn: true },
  { x: COL(4), y: ROW[0], lines: ["Pattern", "detected"] },
  { x: COL(4), y: ROW[2], lines: ["Alert", "created"] },
  { x: COL(5), y: ROW[0], lines: ["Cancel", "within 10 s"] },
  { x: COL(6), y: ROW[0], lines: ["Alert", "cancelled"] },
  { x: COL(5), y: ROW[2], lines: ["Notify", "caregiver"] },
  { x: COL(6), y: ROW[1], lines: ["On my way"] },
  { x: COL(6), y: ROW[2], lines: ["Escalate", "after 60 s"] },
  { x: COL(6), y: ROW[3], lines: ["Accept", "the alert"] },
  { x: COL(7), y: ROW[3], lines: ["Dispatch", "a team"] },
  { x: COL(8), y: ROW[3], lines: ["Close with", "an outcome"] },
];

const FLOW_LINKS: Link[] = [
  { via: across(0, 1, 1) },
  { via: across(1, 2, 1) },
  { via: [[COL(2), T(1)], [COL(2), B(0)]], label: ["share the code"], at: [COL(2) - 10, 170], anchor: "end" },
  { via: [[R(2), ROW[0]], [R(2) + 12, ROW[0]], [R(2) + 12, ROW[2] - 11], [R(2), ROW[2] - 11]] },
  { via: [[R(2), ROW[2] + 11], [COL(3), ROW[2] + 11], [COL(3), B(0)]], label: ["phone linked"], at: [COL(3) + 9, 292], anchor: "start" },
  { via: across(3, 4, 0) },
  { via: [[COL(4), B(0)], [COL(4), T(2)]] },
  { via: [[R(4), ROW[2] - 11], [R(4) + 12, ROW[2] - 11], [R(4) + 12, ROW[0]], [L(5), ROW[0]]], tone: "quiet" },
  { via: across(5, 6, 0), tone: "quiet" },
  { via: [[R(4), ROW[2] + 11], [L(5), ROW[2] + 11]] },
  { via: [[COL(5), T(2)], [COL(5), ROW[1]], [L(6), ROW[1]]] },
  { via: across(5, 6, 2) },
  { via: [[COL(6), B(2)], [COL(6), T(3)]] },
  { via: [[COL(4), B(2)], [COL(4), ROW[3]], [L(6), ROW[3]]], tone: "urgent", label: ["high dependency:", "hospital told at once"], at: [COL(5) - 4, ROW[3] - 25] },
  { via: across(6, 7, 3) },
  { via: across(7, 8, 3) },
  { via: [[R(6), ROW[1]], [COL(7), ROW[1]], [COL(7), T(3)]] },
];

const PHASES: [from: number, to: number, title: string][] = [
  [0, 2, "Set up and pair"],
  [3, 5, "Call for help"],
  [6, 8, "Respond"],
];

export function CallFlow() {
  return (
    <Diagram w={1350} h={545} box={F} areas={LANES} boxes={FLOW} links={FLOW_LINKS} label="How one call moves from the patient to the caregiver and the hospital">
      {PHASES.map(([a, b, title]) => (
        <text key={title} x={(COL(a) + COL(b)) / 2} y="30" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--color-fg)">{title}</text>
      ))}
    </Diagram>
  );
}

// ---------- the parts of the system ----------

const S = { w: 226, h: 76 };
const SYSTEM_AREAS: Area[] = [
  { x: 386, y: 14, w: 640, h: 134, title: "Apps on Vercel" },
  { x: 24, y: 212, w: 1002, h: 278, title: "Server on Render" },
  { x: 1072, y: 306, w: 258, h: 134, title: "Shared code" },
];
const SYSTEM: Box[] = [
  { x: 520, y: 92, lines: ["Hospital dashboard"], sub: ["React, Vite"] },
  { x: 880, y: 92, lines: ["Patient and caregiver app"], sub: ["Expo, React Native"] },
  { x: 154, y: 290, lines: ["Socket hub"], sub: ["Socket.IO"] },
  { x: 520, y: 290, lines: ["Alert service"], sub: ["Cancel and escalation rules"] },
  { x: 880, y: 290, lines: ["REST API"], sub: ["Fastify, JWT sign-in"] },
  { x: 520, y: 432, lines: ["Notifier"], sub: ["Writes to a log for now"], standIn: true },
  { x: 880, y: 432, lines: ["Data store"], sub: ["In memory, clears on restart"], standIn: true },
  { x: 1201, y: 384, lines: ["@peep/core"], sub: ["Bite detector, patterns"] },
];
const SYSTEM_LINKS: Link[] = [
  { via: [[590, 130], [590, 180], [810, 180], [810, 252]], label: ["REST with JWT"], at: [700, 172] },
  { via: [[900, 130], [900, 252]], label: ["REST with JWT"], at: [912, 184], anchor: "start" },
  { via: [[767, 290], [633, 290]], label: ["help, cancel,", "accept, close"], at: [700, 260] },
  { via: [[407, 290], [267, 290]], label: ["every change"], at: [337, 281] },
  { via: [[214, 252], [214, 92], [407, 92]], label: ["live alerts"], at: [306, 83] },
  { via: [[480, 328], [480, 394]], label: ["notify"], at: [470, 365], anchor: "end" },
  { via: [[590, 328], [590, 361], [810, 361], [810, 394]], label: ["alerts, audit log"], at: [700, 352] },
  { via: [[900, 328], [900, 394]], label: ["patients,", "accounts"], at: [911, 357], anchor: "start" },
  { via: [[993, 290], [1201, 290], [1201, 346]], label: ["detect, recommend"], at: [1118, 281] },
];

export function SystemMap() {
  return <Diagram w={1350} h={506} box={S} areas={SYSTEM_AREAS} boxes={SYSTEM} links={SYSTEM_LINKS} label="The apps, the server and the shared code, and what passes between them" />;
}
