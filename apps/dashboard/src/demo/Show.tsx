import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { PeepBox } from "../transport.ts";
import { Button, Icon, Logo } from "../ui.tsx";
import { SCENES, UI, textsFor, type Lang } from "./script.ts";
import { Director, SEATS, StageClock, Stopped, createBox, hideFrameScrollbars, setFrameClock, setFrameFocus, type Pointer, type Seat, type StageBox } from "./stage.ts";

type Mode = "loading" | "playing" | "ended" | "yours" | "failed";

const PHONE_W = 390;
const CAPTION = 26;

const src = (seat: Seat, lang: Lang) => (seat === "hospital" ? "/?box" : `/app?lang=${lang}&box=${seat}`);

function firstLang(): Lang {
  const asked = new URLSearchParams(window.location.search).get("lang");
  if (asked === "vi" || asked === "en") return asked;
  return navigator.language.toLowerCase().startsWith("vi") ? "vi" : "en";
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
}

/** Side by side when there is width for it; otherwise the dashboard above the two phones. */
function arrange(W: number, H: number, watch: Seat[]): Record<Seat, Box> {
  if (W >= 860 || W > H * 1.35) {
    const gap = W > 1000 ? 22 : 12;
    const h = H - CAPTION;
    const phone = Math.min(Math.max(h / 780, 0.4), 0.82, (W * 0.46 - gap * 2) / (2 * PHONE_W));
    const pw = PHONE_W * phone;
    const dw = W - 2 * (pw + gap);
    const board = dw / 1200 >= 0.5 ? dw / 1200 : Math.min(0.62, dw / 620);
    return {
      patient: { x: 0, y: CAPTION, w: pw, h, scale: phone },
      caregiver: { x: pw + gap, y: CAPTION, w: pw, h, scale: phone },
      hospital: { x: 2 * (pw + gap), y: CAPTION, w: dw, h, scale: board },
    };
  }
  const gap = 10;
  const share = !watch.includes("hospital") ? 0.32 : 0.6;
  const free = H - 2 * CAPTION - 6;
  const top = Math.round(free * share);
  const pw = (W - gap) / 2;
  const phones = { y: CAPTION + top + 6 + CAPTION, w: pw, h: free - top, scale: pw / PHONE_W };
  return {
    hospital: { x: 0, y: CAPTION, w: W, h: top, scale: Math.min(0.92, W / 560) },
    patient: { x: 0, ...phones },
    caregiver: { x: pw + gap, ...phones },
  };
}

/** The presentation window: the real apps, playing through one call by themselves. */
export default function Show({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const frames = useRef<Record<Seat, HTMLIFrameElement | null>>({ patient: null, caregiver: null, hospital: null });
  const clock = useRef<StageClock | null>(null);
  const director = useRef<Director | null>(null);
  const goal = useRef(0); // the scene to reach before playing at normal pace

  const [lang, setLang] = useState<Lang>(firstLang);
  const [take, setTake] = useState(0); // a new number loads all three apps afresh
  const [mode, setMode] = useState<Mode>("loading");
  const [scene, setScene] = useState(0);
  const [paused, setPaused] = useState(false);
  const [pointer, setPointer] = useState<Pointer | null>(null);
  const [touched, setTouched] = useState<Seat>("patient"); // on your own turn, the screen in use gets the room
  const [size, setSize] = useState({ w: 0, h: 0 });
  const ui = UI[lang];

  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.focus(); // not the first button, which would open with a focus ring
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, []);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const watch = new ResizeObserver(([e]) => setSize({ w: e!.contentRect.width, h: e!.contentRect.height }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // One take: a fresh backend and clock, then the scenes in order.
  // Before paint, so the backend is in place when the new frames start loading.
  const [box, setBox] = useState<StageBox | null>(null);
  useLayoutEffect(() => {
    const time = new StageClock();
    const mine = createBox(time);
    clock.current = time;
    (window as Window & { peepBox?: PeepBox }).peepBox = mine;
    setMode("loading");
    setBox(mine);

    const d = new Director(frames.current, setPointer);
    director.current = d;
    void (async () => {
      const t = textsFor(lang);
      try {
        await d.until("the apps", () => d.shows("patient", t.chooseRole) && d.shows("caregiver", t.chooseRole) && d.shows("hospital", "Đăng nhập"), 45_000);
        for (const seat of SEATS) {
          const f = frames.current[seat]!;
          setFrameClock(f, time);
          setFrameFocus(f, false);
          hideFrameScrollbars(f);
        }
        d.skipping = true;
        await d.tap("hospital", "Đăng nhập");
        await d.until("the board", () => d.shows("hospital", "Trực tuyến"));
        for (let i = 0; i < SCENES.length; i++) {
          d.skipping = i < goal.current;
          if (!d.skipping) {
            setScene(i);
            setMode("playing");
          }
          await SCENES[i]!.play({ d, t, lang, box: mine, clock: time });
        }
        setMode("ended");
      } catch (err) {
        if (err instanceof Stopped) return;
        console.error(err);
        setMode("failed");
      } finally {
        setPointer(null);
      }
    })();

    return () => {
      d.stop();
      time.dispose();
      delete (window as Window & { peepBox?: PeepBox }).peepBox;
    };
  }, [take, lang]);

  const hold = useCallback((on: boolean) => {
    setPaused(on);
    if (director.current) director.current.paused = on;
    clock.current?.setRate(on ? 0 : 1);
  }, []);

  // Nobody is watching a hidden tab, and browsers slow its timers down.
  useEffect(() => {
    let held = false;
    const change = () => {
      if (document.hidden && mode === "playing" && !paused) {
        held = true;
        hold(true);
      } else if (!document.hidden && held) {
        held = false;
        hold(false);
      }
    };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, [mode, paused, hold]);

  function goTo(n: number) {
    hold(false);
    const d = director.current;
    if (mode === "playing" && n > scene && d) {
      goal.current = n;
      setScene(Math.min(n, SCENES.length - 1));
      d.skipping = true; // finishes this scene at once; the loop carries on from there
      return;
    }
    goal.current = Math.max(0, Math.min(SCENES.length - 1, n));
    setScene(goal.current);
    setTake((x) => x + 1);
  }

  function replay() {
    goTo(0);
  }

  function handOver() {
    clock.current?.setRate(1);
    setTouched("patient");
    director.current?.pressIfShown("hospital", "Hàng đợi"); // narrow boards: from the closed case back to the queue
    for (const seat of SEATS) {
      const f = frames.current[seat];
      setFrameFocus(f, true);
      // After the tap or swipe, so nothing moves under the finger.
      for (const event of ["click", "pointercancel"]) f?.contentWindow?.addEventListener(event, () => setTouched(seat), true);
    }
    setMode("yours");
  }

  const now = SCENES[scene]!;
  const watch = mode === "playing" ? now.watch : SEATS;
  const places = arrange(size.w, size.h, mode === "yours" ? [touched] : watch);
  const text =
    mode === "yours" ? { title: ui.yoursTitle, body: ui.yoursBody }
    : mode === "failed" ? { title: ui.failedTitle, body: ui.failedBody }
    : { title: now.title[lang], body: now.body[lang] };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={ui.window}
      lang={lang}
      tabIndex={-1}
      className="m-auto h-[96dvh] max-h-none w-[min(94rem,97vw)] max-w-none overflow-hidden rounded-3xl bg-[linear-gradient(165deg,#0f4c5c_0%,#0b3a46_55%,#082c36_100%)] p-0 text-white outline-none backdrop:bg-[#031a21]/80 max-lg:h-dvh max-lg:w-screen max-lg:rounded-none"
    >
      <div className="flex h-full flex-col px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 lg:pb-5">
        <header className="flex min-h-12 items-center gap-3 lg:min-h-14 flat:min-h-11">
          <Logo bare className="h-7 w-7" />
          <span className="text-lg font-bold">PEEP AI</span>
          <span className="mr-auto min-w-0 truncate text-sm text-white/75 max-md:hidden">{ui.note}</span>
          <button type="button" lang={lang === "en" ? "vi" : "en"} onClick={() => { hold(false); goal.current = 0; setScene(0); setLang(lang === "en" ? "vi" : "en"); }} className="focus-ring-light ml-auto min-h-11 rounded-lg px-3 text-base font-semibold hover:bg-white/10 md:ml-0">
            {ui.other}
          </button>
          <button type="button" onClick={onClose} aria-label={ui.close} className="focus-ring-light grid h-11 w-11 place-items-center rounded-full hover:bg-white/10">
            <Icon name="close" className="h-6 w-6" />
          </button>
        </header>

        <div ref={area} className="relative min-h-0 flex-1">
          {box && size.w > 0 && SEATS.map((seat) => (
            <Screen
              key={`${seat}-${take}-${lang}`}
              seat={seat}
              name={ui.seat[seat]}
              src={src(seat, lang)}
              place={places[seat]}
              active={mode === "playing" && watch.includes(seat)}
              locked={mode !== "yours"}
              pointer={pointer?.seat === seat ? pointer : null}
              frame={(f) => { frames.current[seat] = f; }}
            />
          ))}
          {mode === "loading" && (
            <div role="status" className="absolute inset-0 grid place-content-center justify-items-center gap-3 rounded-2xl bg-[#0b3a46]">
              <Icon name="spinner" className="h-8 w-8 animate-spin text-care" />
              <p className="font-semibold">{ui.loading}</p>
            </div>
          )}
        </div>

        <div className={mode === "ended" ? "invisible" : ""}>
          <Workflow lang={lang} at={mode === "yours" ? SCENES.length : scene} disabled={mode === "loading"} onPick={goTo} />
          <div className="mt-2 flex flex-col gap-3 lg:mt-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8 flat:mt-1 flat:flex-row flat:items-center flat:justify-between">
            <div aria-live="polite" className="min-h-[5rem] lg:min-h-0 flat:min-h-0">
              <h2 className="text-xl font-bold leading-snug lg:text-2xl flat:text-base">{text.title}</h2>
              <p className="mt-0.5 max-w-[70ch] text-white/85 lg:text-lg flat:hidden">{text.body}</p>
            </div>
            <div className="flex shrink-0 gap-2 *:flex-1 flat:*:min-h-11 lg:gap-3 lg:*:min-w-32 lg:*:flex-none">
              {mode === "yours" || mode === "failed" ? (
                <Button icon="refresh" onClick={replay}>{ui.again}</Button>
              ) : (
                <>
                  <Button className="border-white/40! bg-transparent! text-white! enabled:hover:bg-white/10!" disabled={mode === "loading" || scene === 0} onClick={() => goTo(scene - 1)}>{ui.back}</Button>
                  <Button className="border-white/40! bg-transparent! text-white! enabled:hover:bg-white/10!" disabled={mode === "loading"} onClick={() => hold(!paused)}>{paused ? ui.play : ui.pause}</Button>
                  <Button disabled={mode === "loading"} onClick={() => goTo(scene + 1)}>{ui.next}</Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      {mode === "ended" && <Ending lang={lang} onAgain={replay} onTry={handOver} />}
    </dialog>
  );
}

function Screen({ seat, name, src, place, active, locked, pointer, frame }: { seat: Seat; name: string; src: string; place: Box; active: boolean; locked: boolean; pointer: Pointer | null; frame: (f: HTMLIFrameElement | null) => void }) {
  const { x, y, w, h, scale } = place;
  const shell: CSSProperties = { left: x, top: y, width: w, height: h };
  const inner: CSSProperties = { width: w / scale, height: h / scale, transform: `scale(${scale})`, transformOrigin: "0 0" };
  const dot = 46 / scale;
  // Keep the English name of a Vietnamese button inside its screen.
  const side = pointer && pointer.x * scale > w * 0.6 ? "right-1/2" : pointer && pointer.x * scale < w * 0.4 ? "left-1/2" : "left-1/2 -translate-x-1/2";
  return (
    <figure aria-label={name}>
      <figcaption className={`absolute truncate text-center text-sm font-semibold transition-colors duration-300 ${active ? "text-warm" : "text-white/75"}`} style={{ left: x, top: y - CAPTION, width: w, lineHeight: `${CAPTION - 3}px` }}>
        {name}
      </figcaption>
      <div className={`absolute overflow-clip rounded-xl bg-[#cfefe6] outline-3 transition-[outline-color,height,top] duration-300 lg:rounded-2xl ${active ? "outline-warm" : "outline-[#05212a]"}`} style={shell}>
        <div className="relative" style={inner}>
          <iframe ref={frame} src={src} title={name} tabIndex={locked ? -1 : 0} className="block h-full w-full border-0" data-seat={seat} />
          {locked && <div className="absolute inset-0" />}
          {pointer && (
            <span
              className={`pointer-events-none absolute rounded-full border-warm bg-warm/35 shadow-[0_0_0_6px_rgba(244,162,97,0.25)] transition-[transform,background-color] duration-150 ${pointer.down ? "scale-75 bg-warm/70" : ""}`}
              style={{ left: pointer.x - dot / 2, top: pointer.y - dot / 2, width: dot, height: dot, borderWidth: 3 / scale }}
            >
              {pointer.label && (
                <span className={`absolute bottom-full rounded-md bg-warm font-semibold whitespace-nowrap text-[#06252d] ${side}`} style={{ fontSize: 14 / scale, padding: `${3 / scale}px ${9 / scale}px`, marginBottom: 8 / scale, lineHeight: 1.35 }}>
                  {pointer.label}
                </span>
              )}
            </span>
          )}
        </div>
      </div>
    </figure>
  );
}

const WHO: Record<Seat, string> = {
  patient: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 9a7.5 7.5 0 0 1 15 0",
  caregiver: "M9 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 7.2M18.5 14.5a7 7 0 0 1 3.5 6",
  hospital: "M4 21V5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V21M2.5 21h19M12 7.5v6M9 10.5h6M10 21v-4h4v4",
};

function WhoIcon({ seat, className }: { seat: Seat; className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={WHO[seat]} />
    </svg>
  );
}

/** The workflow as one bite signal: a spike for each step, and who acts in it. */
function Workflow({ lang, at, disabled, onPick }: { lang: Lang; at: number; disabled: boolean; onPick: (i: number) => void }) {
  const ui = UI[lang];
  return (
    <ol className="mt-3 grid grid-cols-8 lg:mt-4 flat:mt-1.5" aria-label={ui.workflow}>
      {SCENES.map((s, i) => {
        const tone = i < at ? "text-care" : i === at ? "text-warm" : "text-white/50";
        return (
          <li key={s.tab.en} aria-current={i === at ? "step" : undefined}>
            <button type="button" disabled={disabled} onClick={() => onPick(i)} aria-label={`${ui.step(i + 1, SCENES.length)}: ${s.tab[lang]}, ${ui.who[s.who]}`} className={`focus-ring-light block w-full rounded-md text-left ${tone}`}>
              <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="block h-7 w-full lg:h-8 flat:h-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" aria-hidden>
                <path vectorEffect="non-scaling-stroke" d={i <= at ? "M0 28H14C22 28 22 3 26 3S30 28 38 28H100" : "M0 28H16C22 28 22 21 26 21S30 28 36 28H100"} />
              </svg>
              <span className="mt-1 flex items-start gap-1.5 pr-2 max-lg:justify-center max-lg:pr-0">
                <WhoIcon seat={s.who} className="mt-0.5 h-4 w-4" />
                <span className={`text-sm leading-tight font-semibold max-lg:hidden ${i === at ? "text-warm" : "text-white/85"}`}>{s.tab[lang]}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Ending({ lang, onAgain, onTry }: { lang: Lang; onAgain: () => void; onTry: () => void }) {
  const ui = UI[lang];
  return (
    <div className="enter absolute inset-x-0 top-12 bottom-0 z-10 grid place-items-center overflow-y-auto bg-[#082c36]/85 p-3 lg:top-14 flat:top-11">
      <div className="w-full max-w-3xl rounded-2xl bg-white p-5 text-fg lg:p-8">
        <h2 className="text-2xl font-bold lg:text-3xl">{ui.endTitle}</h2>
        <p className="mt-1 text-mutedfg">{ui.endBody}</p>
        <ol className="mt-4 grid gap-x-10 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-4">
          {SCENES.map((s, i) => (
            <li key={s.tab.en} className="flex items-center gap-3 border-b border-border py-2">
              <span className="tnum w-5 text-right font-semibold text-accent">{i + 1}</span>
              <span className="min-w-0 flex-1 font-semibold">{s.tab[lang]}</span>
              <span className="flex items-center gap-1.5 text-sm text-mutedfg"><WhoIcon seat={s.who} className="h-4 w-4" />{ui.who[s.who]}</span>
            </li>
          ))}
        </ol>
        <div className="mt-5 flex flex-wrap gap-3 *:flex-1 max-sm:*:px-2">
          <Button icon="refresh" onClick={onAgain}>{ui.again}</Button>
          <Button variant="primary" onClick={onTry}>{ui.try}</Button>
        </div>
      </div>
    </div>
  );
}
