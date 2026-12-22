import type { ButtonHTMLAttributes, ReactNode } from "react";

// Presentational building blocks for the dashboard. No data fetching and no
// alert logic here: everything arrives through props.

const ICONS = {
  alert: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  check: "m5 12.5 4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6 6 18",
  back: "m15 5-7 7 7 7",
  chevron: "m9 5 7 7-7 7",
  truck: "M3 6h11v11H3zM14 10h4l3 3.5V17h-7M7 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  phone: "M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3Z",
  refresh: "M20 11a8 8 0 0 0-14.3-4L3 9.5M3 4.5v5h5M4 13a8 8 0 0 0 14.3 4l2.7-2.5m0 5v-5h-5",
  queue: "M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  patients: "M9 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 7.2M18.5 14.5a7 7 0 0 1 3.5 6",
  route: "M5 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm14 14a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM7.5 5H15a3.5 3.5 0 0 1 0 7H9a3.5 3.5 0 0 0 0 7h7.5",
  spinner: "M12 3a9 9 0 1 0 9 9",
  exit: "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10",
  offline: "M3 3l18 18M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 4-2.4M19 12a10 10 0 0 0-5-2.7M12 19h.01",
  chat: "M4 5h16v11H9l-5 4V5Zm4 5h8M8 13h5",
  mic: "M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm-6.5-3a6.5 6.5 0 0 0 13 0M12 18v3",
  bell: "M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Zm4 11a2.2 2.2 0 0 0 4 0",
  bellOff: "M3 3l18 18M8.7 4.2A6 6 0 0 1 18 9c0 2.3.4 4 .9 5.2M17 16.5H3.5S6 15 6 9c0-.6.1-1.2.3-1.8M10 20a2.2 2.2 0 0 0 4 0",
  pin: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d={ICONS[name]} />
    </svg>
  );
}

export type Tone = "danger" | "warn" | "ok" | "info" | "neutral" | "brand";

const TONES: Record<Tone, string> = {
  danger: "border-danger/30 bg-dangersoft text-danger",
  warn: "border-warn/30 bg-warnsoft text-warn",
  ok: "border-ok/30 bg-oksoft text-ok",
  info: "border-info/25 bg-infosoft text-info",
  neutral: "border-border bg-raised text-mutedfg",
  brand: "border-accent/30 bg-accentsoft text-accent",
};

/** Status is always icon and/or words plus colour, never colour alone. `solid` is for the urgent mark only. */
export function Chip({ tone = "neutral", icon, solid = false, children }: { tone?: Tone; icon?: IconName; solid?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 max-w-full rounded-md border px-2 py-0.5 text-sm font-semibold ${solid ? "border-danger bg-danger text-white" : TONES[tone]}`}>
      {icon && <Icon name={icon} className="h-3.5 w-3.5" />}
      {children}
    </span>
  );
}

// The danger button answers in colour only: no movement on an urgent control.
const VARIANTS = {
  primary: "motion-safe:enabled:active:scale-[0.98] border-accent bg-accent text-white enabled:hover:bg-accenth",
  danger: "border-danger bg-danger text-white enabled:hover:bg-dangerh enabled:active:bg-dangerh",
  dangerOutline: "border-danger bg-card text-danger enabled:hover:bg-dangersoft enabled:active:bg-dangersoft",
  outline: "motion-safe:enabled:active:scale-[0.98] border-control bg-card text-fg enabled:hover:bg-raised",
};

export function Button({
  variant = "outline",
  icon,
  busy = false,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS; icon?: IconName; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      aria-busy={busy || undefined}
      className={`focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-base font-semibold leading-tight transition duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
    >
      {busy ? <Icon name="spinner" className="h-5 w-5 animate-spin" /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** Failure notice. `role="alert"` so it is read out as soon as it appears. */
export function ErrorNote({ children, action, tone = "danger" }: { children: ReactNode; action?: ReactNode; tone?: "danger" | "warn" }) {
  return (
    <div role="alert" className={`enter flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 ${tone === "warn" ? "border-warn/50 bg-warnsoft text-warn" : "border-danger/40 bg-dangersoft text-danger"}`}>
      <Icon name={tone === "warn" ? "offline" : "alert"} />
      <p className="min-w-0 flex-1 basis-52 font-medium">{children}</p>
      {action}
    </div>
  );
}

export function Avatar({ text, urgent }: { text: string; urgent: boolean }) {
  return (
    <span
      className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border text-base font-semibold ${
        urgent ? "border-danger/30 bg-dangersoft text-danger" : "border-border bg-accentsoft text-accent"
      }`}
      aria-hidden
    >
      {text}
    </span>
  );
}

const peak = (x: number) => `H${x - 6}C${x - 2} 26 ${x - 2} 6 ${x} 6S${x + 2} 26 ${x + 6} 26`;
const GLYPHS: Record<string, string> = {
  double_bite: `M2 26${peak(24)}${peak(40)}H62`,
  triple_bite: `M2 26${peak(16)}${peak(32)}${peak(48)}H62`,
  long_clench: "M2 26H12C16 26 15 8 20 8H44C49 8 48 26 52 26H62",
  bite_pause_bite: `M2 26${peak(14)}${peak(50)}H62`,
};

/** The shape of a cue pattern as bite force over time. Always shown with its name. */
export function PatternGlyph({ id, dark = false }: { id: string; dark?: boolean }) {
  return (
    <svg viewBox="0 0 64 32" className={`h-10 w-20 shrink-0 rounded-lg px-1.5 ${dark ? "bg-white/10 text-care" : "bg-accentsoft text-accent"}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={GLYPHS[id] ?? "M2 26H62"} />
    </svg>
  );
}

/**
 * Echo Bridge, the PEEP AI mark: the patient's arc, the caregiver's wider arc and
 * the signal between them. `bare` drops the tile where the surface is already the
 * brand teal. Keep the geometry; do not add shadows or a medical cross.
 */
export function Logo({ bare = false, className = "h-11 w-11" }: { bare?: boolean; className?: string }) {
  return (
    <svg viewBox={bare ? "12 12 38 42" : "0 0 64 64"} className={`shrink-0 ${className}`} fill="none" strokeWidth="6" strokeLinecap="round" aria-hidden focusable="false">
      {!bare && <rect width="64" height="64" rx="16" className="fill-accent" />}
      <path d="M22 18C33.046 18 42 26.954 42 38" stroke="#ffffff" />
      <path d="M22 30C26.418 30 30 33.582 30 38" className="stroke-care" />
      <circle cx="22" cy="46" r="4.5" strokeWidth="0" className="fill-warm" />
    </svg>
  );
}
