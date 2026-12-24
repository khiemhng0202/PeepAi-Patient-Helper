import { useEffect, useRef, useState } from "react";
import { Button, Icon } from "../ui.tsx";
import { TOUR, type TourScreen } from "./content.ts";

const HASH = "#tour";

/** Opens from a button or straight from /demo#tour, so the tour has its own link. */
export function useTour() {
  const [open, setOpen] = useState(() => window.location.hash === HASH);
  useEffect(() => {
    const sync = () => setOpen(window.location.hash === HASH);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return {
    open,
    show: () => {
      history.replaceState(null, "", HASH);
      setOpen(true);
    },
    close: () => {
      if (window.location.hash === HASH) history.replaceState(null, "", window.location.pathname + window.location.search);
      setOpen(false);
    },
  };
}

/**
 * Seven slides on a scroll-snap track, so a swipe, the buttons, the arrow keys
 * and the step marks all move the same thing. Pictures only: it works while the
 * demo server is still asleep.
 */
export function Tour({ open, onClose, onTry }: { open: boolean; onClose: () => void; onTry: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const settle = useRef(0);
  const [at, setAt] = useState(0);
  const last = TOUR.length - 1;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      track.current?.scrollTo({ left: 0, behavior: "instant" });
      setAt(0);
    }
    if (!open && d.open) d.close();
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  function go(i: number) {
    const t = track.current;
    const next = Math.max(0, Math.min(last, i));
    if (!t || next === at) return;
    setAt(next);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    t.scrollTo({ left: next * t.clientWidth, behavior: calm ? "instant" : "smooth" });
  }

  // A swipe has no click to tell us the slide, so read it once the track rests.
  function onScroll() {
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const t = track.current;
      if (t && t.clientWidth) setAt(Math.round(t.scrollLeft / t.clientWidth));
    }, 140);
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        go(at + (e.key === "ArrowRight" ? 1 : -1));
      }}
      aria-labelledby="tour-title"
      className="m-auto h-[min(46rem,94dvh)] max-h-none w-[min(74rem,95vw)] max-w-none overflow-hidden rounded-3xl bg-[linear-gradient(150deg,#ffffff_0%,#eaf7f3_55%,#d3ece6_100%)] p-0 text-fg [--phone:min(32rem,calc(94dvh-14rem),calc(87.5vw-30rem))] backdrop:bg-[#05212a]/75 max-lg:h-dvh max-lg:w-screen max-lg:rounded-none"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 pt-3 pr-3 pl-5 lg:pt-5 lg:pr-6 lg:pl-12">
          <h2 id="tour-title" className="text-lg font-bold">Quick tour</h2>
          <button type="button" onClick={onClose} aria-label="Close the tour" className="focus-ring grid h-11 w-11 place-items-center rounded-full text-accent hover:bg-accentsoft">
            <Icon name="close" className="h-6 w-6" />
          </button>
        </div>
        <p className="sr-only" aria-live="polite">{open && `Step ${at + 1} of ${TOUR.length}: ${TOUR[at]!.title}`}</p>

        <div ref={track} onScroll={onScroll} className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TOUR.map((s, i) => (
            <section
              key={s.title}
              aria-hidden={i !== at}
              className="flex h-full w-full shrink-0 snap-center snap-always flex-col gap-5 overflow-hidden px-5 pt-1 lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-center lg:gap-12 lg:px-12 lg:pt-0"
            >
              <div>
                <p className="inline-block rounded-md bg-accent px-2 py-0.5 text-sm font-semibold text-white">
                  Step {i + 1} of {TOUR.length}
                </p>
                <h3 className="mt-3 text-[1.6rem] font-bold leading-[1.15] tracking-[-0.015em] lg:text-[2.1rem]">{s.title}</h3>
                <p className="mt-2 text-mutedfg lg:mt-3 lg:text-lg lg:leading-normal">{s.body}</p>
              </div>
              <div className="flex min-h-0 flex-1 items-start justify-center gap-6 lg:items-center">
                {s.screens.map((x) => (
                  <Shot key={x.src} screen={x} near={open && Math.abs(i - at) <= 1} />
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="grid grid-cols-2 items-center gap-x-3 gap-y-1 border-t border-border bg-white/70 px-5 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:grid-cols-[auto_1fr_auto] lg:px-12 lg:py-3">
          <Marks at={at} onPick={go} />
          <Button icon="back" disabled={at === 0} onClick={() => go(at - 1)} className="lg:order-1 lg:min-w-28">Back</Button>
          {at === last ? (
            <Button variant="primary" onClick={onTry} className="lg:order-3 lg:min-w-44">Try it live</Button>
          ) : (
            <Button variant="primary" onClick={() => go(at + 1)} className="lg:order-3 lg:min-w-44">Next</Button>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** The bite signal as a progress line, as in the video: one spike per step. */
function Marks({ at, onPick }: { at: number; onPick: (i: number) => void }) {
  return (
    <div className="col-span-2 flex justify-center lg:order-2 lg:col-span-1" role="group" aria-label="Go to a step">
      {TOUR.map((s, i) => (
        <button key={s.title} type="button" onClick={() => onPick(i)} aria-label={`Step ${i + 1}: ${s.title}`} aria-current={i === at ? "step" : undefined} className="focus-ring h-11 w-11 rounded-md">
          <svg viewBox="0 0 44 44" className={`h-full w-full ${i === at ? "text-[#d9772f]" : i < at ? "text-accent" : "text-control/60"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={i <= at ? "M0 33H13C19 33 19 11 22 11S25 33 31 33H44" : "M0 33H14C19 33 19 26 22 26S25 33 30 33H44"} />
          </svg>
        </button>
      ))}
    </div>
  );
}

function Shot({ screen, near }: { screen: TourScreen; near: boolean }) {
  const { src, small, alt, caption, ring, wide, extra } = screen;
  const mark = (at: readonly number[], show: string) => (
    <span
      className={`absolute outline-3 outline-offset-2 outline-warm ${show} ${ring?.round ? "rounded-full" : "rounded-xl"}`}
      style={{ left: `${at[0]}%`, top: `${at[1]}%`, width: `${at[2]}%`, height: `${at[3]}%` }}
    >
      {ring?.label && (
        <span className="absolute right-0 bottom-full mb-2.5 rounded-md bg-warm px-2.5 py-1 text-base font-semibold whitespace-nowrap text-[#06252d]">{ring.label}</span>
      )}
    </span>
  );
  return (
    <figure className={`flex-col items-center ${extra ? "hidden sm:flex" : "flex"} ${wide ? "w-full max-w-[26rem] lg:max-w-none" : ""}`}>
      <figcaption className="mb-2 text-sm font-semibold text-accent">{caption}</figcaption>
      <div
        className={
          wide
            ? "w-full rounded-2xl bg-[#05212a] p-1.5 shadow-[0_18px_40px_-18px_rgba(8,44,54,0.55)]"
            : "rounded-[2.1rem] bg-[#05212a] p-2 shadow-[0_18px_40px_-18px_rgba(8,44,54,0.55)] max-lg:w-[min(18rem,74vw)] lg:h-[var(--phone)]"
        }
      >
        <div className={`relative overflow-hidden ${wide ? "rounded-xl" : "aspect-[390/720] rounded-[1.65rem] lg:h-full"}`}>
          <picture>
            {small && <source media="(max-width: 63.99em)" srcSet={small.src} width={small.w} height={small.h} />}
            <img src={src} alt={alt} width={wide ? 2400 : 780} height={wide ? 1500 : 1440} loading={near ? "eager" : "lazy"} decoding="async" className="block h-auto w-full" />
          </picture>
          {ring && mark(ring.at, small ? "max-lg:hidden" : "")}
          {small && mark(small.ring, "lg:hidden")}
        </div>
      </div>
    </figure>
  );
}
