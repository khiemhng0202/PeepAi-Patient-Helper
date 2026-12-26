import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { API_URL } from "../api.ts";
import { Icon, Logo } from "../ui.tsx";
import { CHAPTERS, FLOW_NOTES, MORE, SCREEN_NAME, STEPS, SYSTEM_NOTES, WORDS, type Screen } from "./content.ts";
import { CallFlow, SystemMap } from "./Diagrams.tsx";
import { Tour, useTour } from "./Tour.tsx";

// Only loaded when opened: it carries a whole backend with it.
const Show = lazy(() => import("./Show.tsx"));

// The judge page: both apps running live side by side, with a guide that follows
// along. The apps are same-origin iframes, so progress is read from their text.

const SRC: Record<Screen, string> = { phone: "/app?lang=en", hospital: "/" };
const HOSPITAL = { w: 1200, h: 750, bezel: 8 };
const PHONE = { w: 390, h: 800, bezel: 10 };
const GAP = 32;

/** The presentation has its own address, /play, for the QR code on the slides. */
function useShow() {
  const isPlay = () => /^\/play\/?$/.test(window.location.pathname);
  const [open, setOpen] = useState(isPlay);
  // Arriving straight at /play, the live apps behind the window wait until it closes.
  const [waited, setWaited] = useState(() => !isPlay());
  return {
    open,
    pageReady: waited,
    show: () => {
      history.replaceState(null, "", "/play");
      setOpen(true);
    },
    close: () => {
      if (isPlay()) history.replaceState(null, "", "/demo");
      setOpen(false);
      setWaited(true);
    },
  };
}

type Server = "starting" | "ready" | "slow";

/** The free backend sleeps when idle. Wake it, then keep it awake while the page is open. */
function useServer(): Server {
  const [state, setState] = useState<Server>("starting");
  useEffect(() => {
    let live = true;
    let timer = 0;
    const started = Date.now();
    async function ping() {
      let ok = false;
      try {
        const res = await fetch(`${API_URL}/health`, { cache: "no-store" });
        ok = res.ok && ((await res.json()) as { ok?: boolean }).ok === true;
      } catch {
        /* still asleep */
      }
      if (!live) return;
      if (ok) setState("ready");
      else setState((s) => (s === "ready" || Date.now() - started < 75_000 ? s : "slow"));
      timer = window.setTimeout(ping, ok ? 5 * 60_000 : 2500);
    }
    void ping();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return state;
}

const textOf = (f: HTMLIFrameElement | null): string => {
  try {
    return f?.contentDocument?.body?.textContent ?? "";
  } catch {
    return "";
  }
};

/** Which steps are done, read from what each app shows (English or Vietnamese). */
function useProgress(phone: RefObject<HTMLIFrameElement>, hospital: RefObject<HTMLIFrameElement>, run: number): boolean[] {
  const [done, setDone] = useState<boolean[]>(() => STEPS.map(() => false));
  useEffect(() => {
    setDone(STEPS.map(() => false));
    const id = setInterval(() => {
      const p = textOf(phone.current);
      const h = textOf(hospital.current);
      const calling = /CALL AGAIN|GỌI LẠI/.test(p);
      const patientIn = calling || /CALL FOR HELP|GỌI CỨU/.test(p);
      const answered = calling && /hospital received your call|hospital logged an ambulance|is on the way|Bệnh viện đã|đang đến/.test(p);
      setDone((d) => {
        const next = [
          d[0] || patientIn,
          d[1] || h.includes("Tải lại"),
          d[2] || calling,
          d[3] || answered,
          d[4] || (d[3]! && patientIn && !calling),
        ];
        return next.some((v, i) => v !== d[i]) ? next : d;
      });
    }, 500);
    return () => clearInterval(id);
  }, [phone, hospital, run]);
  return done;
}

const isWide = () => window.matchMedia("(min-width: 64em)").matches;

/** Desktop: both screens at one height, as large as the window allows. Phones: one screen at its real size. */
function useStage(ref: RefObject<HTMLDivElement>) {
  const [size, setSize] = useState({ wide: true, hospital: 0.7, phone: 0.7 });
  useLayoutEffect(() => {
    function measure() {
      const width = ref.current?.clientWidth ?? 0;
      const byWidth = (width - GAP - 34) / (HOSPITAL.w + (PHONE.w * HOSPITAL.h) / PHONE.h);
      const byHeight = (Math.max(520, window.innerHeight - 220) - 2 * HOSPITAL.bezel) / HOSPITAL.h;
      const hospital = Math.max(0.3, Math.min(byWidth, byHeight, 1));
      const outer = hospital * HOSPITAL.h + 2 * HOSPITAL.bezel;
      setSize({ wide: isWide(), hospital, phone: (outer - 2 * PHONE.bezel) / PHONE.h });
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [ref]);
  return size;
}

export function DemoPage() {
  const awake = useServer();
  const tour = useTour();
  const show = useShow();
  const server: Server = show.pageReady ? awake : "starting";
  const phone = useRef<HTMLIFrameElement>(null);
  const hospital = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  const done = useProgress(phone, hospital, run);
  const { wide, ...scale } = useStage(stage);
  const [picked, setPicked] = useState<number | null>(null); // small screens: a step opened by hand
  const [tab, setTab] = useState<Screen>("phone"); // small screens: the visible app

  const firstOpen = done.indexOf(false);
  const finished = firstOpen === -1;
  const current = finished ? STEPS.length - 1 : firstOpen;
  const shown = picked ?? current;
  useEffect(() => setPicked(null), [current]);

  function restart() {
    try {
      sessionStorage.removeItem("peep.session"); // the patient app's sign-in
    } catch {
      /* private mode */
    }
    setPicked(null);
    setTab("phone");
    setRun((n) => n + 1);
  }

  const screen = (kind: Screen) => (
    <AppScreen
      key={kind}
      kind={kind}
      frame={kind === "phone" ? phone : hospital}
      run={run}
      server={server}
      onTour={tour.show}
      scale={wide ? scale[kind] : null}
      hidden={!wide && tab !== kind}
      active={!finished && server === "ready" && STEPS[current]!.screen === kind}
    />
  );

  return (
    <div className="min-h-full bg-[#f3faf8] text-fg">
      <div className="bg-[linear-gradient(165deg,#0f4c5c_0%,#0b3a46_55%,#082c36_100%)] text-white">
        <div className="mx-auto max-w-[1480px] px-4 pb-10 sm:px-8 lg:pb-14">
          <header className="flex min-h-16 items-center justify-between gap-4">
            <span className="flex items-center gap-2.5 text-xl font-bold">
              <Logo bare className="h-8 w-8" />
              PEEP AI
            </span>
            <nav aria-label="On this page" className="mr-auto ml-4 hidden gap-x-6 text-base font-medium md:flex">
              {[["#video", "Video"], ["#more", "More to try"], ["#words", "Dashboard in English"], ["#how", "How it works"]].map(([href, text]) => (
                <a key={href} href={href} className="focus-ring-light inline-flex min-h-11 items-center rounded text-white/85 hover:text-white hover:underline hover:underline-offset-4">{text}</a>
              ))}
            </nav>
            <div className="flex items-center gap-x-5">
              {done.some(Boolean) && (
                <button type="button" onClick={restart} className="focus-ring-light inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold underline decoration-white/40 underline-offset-4 hover:decoration-white">
                  <Icon name="refresh" className="h-4 w-4" />
                  Start over
                </button>
              )}
              <ServerStatus state={server} />
            </div>
          </header>

          <div className="grid gap-x-12 gap-y-3 pb-4 pt-2 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-end xl:grid-cols-[auto_minmax(0,1fr)_auto]">
            <h1 className="text-[1.65rem] font-bold leading-[1.15] tracking-[-0.02em] sm:text-[2.6rem]">
              Call for help on the phone.
              <br />
              Answer it at the hospital.
            </h1>
            <p className="max-w-[62ch] text-white/85 lg:pb-1">
              PEEP AI is for patients who cannot speak or use their hands. They bite a set pattern, and a jaw sensor sends the alert. Both apps below are live,
              so you can play the patient and the hospital at once.
            </p>
            <div className="mt-1 flex flex-wrap gap-2 lg:col-start-2 xl:col-start-3 xl:mb-1 xl:flex-col">
              <button type="button" onClick={show.show} className="focus-ring-light inline-flex min-h-12 items-center justify-center gap-2.5 rounded-lg bg-white px-5 text-base font-semibold text-accent hover:bg-[#e4f2f1] xl:min-h-11">
                <PlayIcon />
                Watch it run
              </button>
              <button type="button" onClick={tour.show} className="focus-ring-light inline-flex min-h-12 items-center justify-center gap-2.5 rounded-lg border border-white/50 px-5 text-base font-semibold hover:bg-white/10 xl:min-h-11">
                <TourIcon />
                Take the quick tour
              </button>
            </div>
          </div>

          <Guide done={done} current={finished ? -1 : current} shown={shown} wide={wide} onPick={(i) => { setPicked(i); setTab(STEPS[i]!.screen); }} />

          {/* The height is reserved, so the screens do not jump when the message appears. */}
          <p role="status" className="min-h-9 pt-3 font-semibold text-care max-lg:min-h-5">
            {finished && "All five steps done. The call went from the patient to the hospital and back."}
          </p>

          <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1 lg:hidden" role="group" aria-label="Choose a screen">
            {(["phone", "hospital"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={tab === k}
                onClick={() => setTab(k)}
                className={`focus-ring-light flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-base font-semibold ${tab === k ? "bg-white text-accent" : "text-white"}`}
              >
                {!finished && STEPS[current]!.screen === k && <span className="h-2.5 w-2.5 rounded-full bg-warm" aria-label="Next step is here" />}
                {k === "phone" ? "Phone" : "Hospital"}
              </button>
            ))}
          </div>

          <div ref={stage} id="live" className="scroll-mt-4 lg:flex lg:justify-center" style={{ gap: GAP }}>
            {screen("phone")}
            {screen("hospital")}
          </div>
          <p className="mt-5 max-w-[80ch] text-sm text-white/75">
            Everyone shares this demo, so another visitor's alert may appear. All patients are made up, and the data clears when the server restarts.
          </p>
        </div>
      </div>

      <main className="mx-auto max-w-[1480px] px-4 sm:px-8">
        <Walkthrough />

        <section aria-labelledby="more" className="border-t border-border py-12 lg:py-16">
          <h2 id="more" className="scroll-mt-6 text-3xl font-bold tracking-[-0.01em]">More to try</h2>
          <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-3">
            {MORE.map((m) => (
              <div key={m.title}>
                <h3 className="text-xl font-bold">{m.title}</h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 marker:font-semibold marker:text-accent">
                  {m.steps.map((s) => (
                    <li key={s} className="pl-1"><Copy text={s} /></li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="words" className="border-t border-border py-12 lg:py-16">
          <h2 id="words" className="scroll-mt-6 text-3xl font-bold tracking-[-0.01em]">The dashboard in English</h2>
          <p className="mt-2 max-w-[62ch] text-mutedfg">The hospital dashboard is in Vietnamese. These are the words you will see on it.</p>
          <dl className="mt-6 grid gap-x-12 sm:grid-cols-2 lg:grid-cols-3">
            {WORDS.map(([vi, en]) => (
              <div key={vi} className="flex items-baseline justify-between gap-4 border-b border-border py-3">
                <dt lang="vi" className="font-semibold">{vi}</dt>
                <dd className="text-right text-mutedfg">{en}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="how" className="border-t border-border py-12 lg:py-16">
          <h2 id="how" className="scroll-mt-6 text-3xl font-bold tracking-[-0.01em]">How it works</h2>
          <p className="mt-2 max-w-[62ch] text-mutedfg">Dashed boxes are temporary stand-ins in this prototype.<span className="lg:hidden"> Swipe a diagram sideways to see all of it.</span></p>
          <h3 className="mt-8 text-xl font-bold">One call, from pairing to response</h3>
          <CallFlow />
          <Notes title="Notes on each step" items={FLOW_NOTES} />
          <h3 className="mt-12 text-xl font-bold">The parts of the system</h3>
          <SystemMap />
          <Notes title="Notes on each part" items={SYSTEM_NOTES} />
        </section>
      </main>

      <Tour
        open={tour.open}
        onClose={tour.close}
        onTry={() => {
          tour.close();
          setTab("phone");
          document.getElementById(wide ? "steps" : "live")?.scrollIntoView({ block: "start" });
        }}
      />

      {show.open && (
        <Suspense fallback={<div className="fixed inset-0 z-50 bg-[#0b3a46]" />}>
          <Show onClose={show.close} />
        </Suspense>
      )}

      <footer className="bg-accent text-white">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-x-10 gap-y-4 px-4 py-8 sm:px-8">
          <p className="max-w-[60ch]">PEEP AI is a working prototype on simulated signals. It does not replace the 115 emergency number.</p>
          <nav aria-label="Links" className="flex flex-wrap gap-x-6 gap-y-2 font-semibold">
            <FooterLink href={SRC.phone}>Patient and caregiver app</FooterLink>
            <FooterLink href={SRC.hospital}>Hospital dashboard</FooterLink>
            <FooterLink href="https://github.com/khiemhng0202/PeepAi-Patient-Helper">Source code</FooterLink>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function Notes({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <details className="group mt-3">
      <summary className="focus-ring inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg font-semibold text-accent [&::-webkit-details-marker]:hidden">
        <Icon name="chevron" className="h-4 w-4 transition-transform duration-150 group-open:rotate-90" />
        {title}
      </summary>
      <dl className="mt-3 grid gap-x-12 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([name, body]) => (
          <div key={name}>
            <dt className="font-semibold">{name}</dt>
            <dd className="mt-0.5 text-mutedfg">{body}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Button names are written **like this** in content.ts. */
function Copy({ text }: { text: string }) {
  return <>{text.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-semibold">{part}</strong> : part))}</>;
}

function FooterLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="focus-ring-light inline-flex min-h-11 items-center underline decoration-white/40 underline-offset-4 hover:decoration-white">
      {children}
    </a>
  );
}

function ServerStatus({ state }: { state: Server }) {
  return (
    <p role="status" className="flex items-center gap-2 text-sm font-medium text-white/90">
      {state === "ready" ? <Icon name="check" className="h-4 w-4 text-care" /> : <Icon name="spinner" className="h-4 w-4 animate-spin" />}
      {state === "ready" ? "Demo is ready" : "Starting the demo"}
    </p>
  );
}

/** Five steps along one bite signal. Each finished step becomes a full spike, as in the video. */
function Guide({ done, current, shown, wide, onPick }: { done: boolean[]; current: number; shown: number; wide: boolean; onPick: (i: number) => void }) {
  return (
    <ol id="steps" className="grid scroll-mt-4 grid-cols-5" aria-label="How to try the demo">
      {STEPS.map((s, i) => {
        const state = done[i] ? "done" : i === current ? "current" : "todo";
        const ink = state === "done" ? "text-care" : state === "current" ? "text-warm" : "text-white/45";
        return (
          <li key={s.title} aria-current={state === "current" ? "step" : undefined} className="contents">
            <div className="row-start-1 min-w-0" style={{ gridColumn: i + 1 }}>
              <button
                type="button"
                onClick={() => onPick(i)}
                aria-label={`Step ${i + 1}: ${s.title}${state === "done" ? ", done" : ""}`}
                disabled={wide} // every step is already written out below
                className="focus-ring-light relative block h-[4.6rem] w-full rounded-md"
              >
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-white/25" />
                <svg viewBox="0 0 56 44" className={`absolute bottom-0 left-0 h-11 w-14 origin-bottom transition-transform duration-300 max-lg:left-1/2 max-lg:-ml-7 ${ink} ${state === "done" ? "" : state === "current" ? "scale-y-[0.62]" : "scale-y-[0.22]"}`} aria-hidden>
                  <path d="M0 43H12C21 43 24 2 28 2S35 43 44 43H56Z" fill="currentColor" />
                </svg>
                <span
                  className={`absolute left-0 ml-4 grid h-6 w-6 place-items-center rounded-full text-sm font-bold transition-[bottom] duration-300 max-lg:left-1/2 max-lg:-ml-3 ${
                    state === "done" ? "bottom-[2.95rem] bg-care text-[#06252d]" : state === "current" ? "bottom-[1.95rem] bg-warm text-[#06252d]" : "bottom-[0.9rem] bg-white/20 text-white"
                  } ${shown === i ? "max-lg:outline-2 max-lg:outline-offset-2 max-lg:outline-white" : ""}`}
                >
                  {state === "done" ? <Icon name="check" className="h-4 w-4" /> : i + 1}
                </span>
              </button>
            </div>
            <div className={`row-start-2 min-w-0 pt-3 lg:pr-6 ${shown === i ? "max-lg:col-span-5 max-lg:col-start-1" : "max-lg:hidden"}`}>
              <p className={`flex items-center gap-1.5 text-sm font-medium ${state === "current" ? "text-warm" : "text-white/75"}`}>
                <ScreenIcon kind={s.screen} />
                {SCREEN_NAME[s.screen]}
              </p>
              <p className="mt-0.5 text-lg font-bold leading-snug">{s.title}</p>
              <p className="mt-1 text-base leading-normal text-white/85"><Copy text={s.body} /></p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="currentColor" aria-hidden>
      <path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2Z" />
    </svg>
  );
}

function TourIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 5h10a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 17 19H7a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 7 5ZM2 8v8M22 8v8M10.5 9.5v5l4-2.5Z" />
    </svg>
  );
}

function ScreenIcon({ kind }: { kind: Screen }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={kind === "phone" ? "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 15h2" : "M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm8 12v4m-4 0h8"} />
    </svg>
  );
}

/** One live app. `scale` is null on small screens, where the app runs at its real size. */
function AppScreen({
  kind,
  frame,
  run,
  server,
  onTour,
  scale,
  hidden,
  active,
}: {
  kind: Screen;
  frame: RefObject<HTMLIFrameElement>;
  run: number;
  server: Server;
  onTour: () => void;
  scale: number | null;
  hidden: boolean;
  active: boolean;
}) {
  const base = kind === "phone" ? PHONE : HOSPITAL;
  const shell: CSSProperties =
    scale == null
      ? { width: "100%", height: "min(46rem, 84svh)" }
      : { width: base.w * scale + 2 * base.bezel, height: base.h * scale + 2 * base.bezel, padding: base.bezel };
  const inner: CSSProperties = scale == null ? { width: "100%", height: "100%" } : { width: base.w, height: base.h, transform: `scale(${scale})`, transformOrigin: "0 0" };
  const radius = kind === "phone" ? "lg:rounded-[2.4rem]" : "lg:rounded-2xl";
  const innerRadius = kind === "phone" ? "lg:rounded-[1.8rem]" : "lg:rounded-lg";

  return (
    <section aria-label={SCREEN_NAME[kind]} className={hidden ? "hidden" : "shrink-0"}>
      <div className="flex min-h-11 items-center justify-between gap-3 text-base">
        <h2 className="flex items-center gap-2 font-semibold">
          <ScreenIcon kind={kind} />
          {SCREEN_NAME[kind]}
        </h2>
        <a href={SRC[kind]} target="_blank" rel="noreferrer" className="focus-ring-light inline-flex min-h-11 items-center text-sm text-white/80 underline decoration-white/40 underline-offset-4 hover:text-white">
          Open in new tab
        </a>
      </div>
      <div
        className={`overflow-clip rounded-xl bg-[#05212a] outline-2 outline-offset-4 transition-[outline-color] duration-300 ${radius} ${active ? "outline-warm" : "outline-transparent"}`}
        style={shell}
      >
        {/* clip, not hidden: when an app moves focus, the browser would scroll a hidden box
            and push the scaled frame out of view. */}
        <div className={`relative h-full w-full overflow-clip ${innerRadius}`}>
          {server === "ready" ? (
            <iframe key={run} ref={frame} src={SRC[kind]} title={SCREEN_NAME[kind]} className="block border-0 bg-[#cfefe6]" style={inner} />
          ) : (
            <Waiting slow={server === "slow"} onTour={kind === "phone" ? onTour : undefined} />
          )}
        </div>
      </div>
    </section>
  );
}

function Waiting({ slow, onTour }: { slow: boolean; onTour?: () => void }) {
  return (
    <div className="grid h-full place-content-center gap-3 bg-accenth p-6 text-center">
      <Icon name="spinner" className="mx-auto h-7 w-7 animate-spin text-care" />
      <p className="font-semibold">{slow ? "The demo server is not answering yet" : "Starting the demo server"}</p>
      <p className="mx-auto max-w-[28ch] text-base text-white/80">
        {slow ? "Still trying. You can watch the video below while you wait." : "It sleeps when nobody is here and takes about 30 seconds to wake."}
      </p>
      {onTour && (
        <button type="button" onClick={onTour} className="focus-ring-light mx-auto min-h-11 rounded-lg border border-white/50 px-4 text-base font-semibold hover:bg-white/10">
          Take the tour meanwhile
        </button>
      )}
    </div>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Walkthrough() {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const playing = CHAPTERS.findLastIndex((c) => time >= c.at);

  function jump(at: number) {
    const v = video.current;
    if (!v) return;
    v.currentTime = at;
    setTime(at);
    void v.play().catch(() => {});
    const top = v.getBoundingClientRect().top;
    if (top < 0) v.scrollIntoView({ block: "start" });
  }

  return (
    <section aria-labelledby="video" className="py-12 lg:py-16">
      <h2 id="video" className="scroll-mt-6 text-3xl font-bold tracking-[-0.01em]">Watch the full walkthrough</h2>
      <p className="mt-2 max-w-[62ch] text-mutedfg">A two-minute tour of the whole product. Pick a part to jump to it.</p>
      <div className="mt-6 grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <video
          ref={video}
          controls
          playsInline
          preload="metadata"
          poster="/media/peep-ai-introduction.jpg"
          src="/media/peep-ai-introduction.mp4"
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          className="aspect-video w-full rounded-2xl bg-accenth"
        />
        <ol className="flex flex-col justify-between">
          {CHAPTERS.map((c, i) => (
            <li key={c.at} className="border-b border-border last:border-0">
              <button
                type="button"
                onClick={() => jump(c.at)}
                aria-current={i === playing ? "true" : undefined}
                className={`focus-ring flex w-full items-baseline gap-4 rounded-md px-2 py-2.5 text-left hover:bg-accentsoft ${i === playing ? "bg-accentsoft" : ""}`}
              >
                <span className="tnum w-9 shrink-0 text-base font-semibold text-accent">{clock(c.at)}</span>
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug">{c.title}</span>
                  <span className="block text-sm text-mutedfg">{c.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
