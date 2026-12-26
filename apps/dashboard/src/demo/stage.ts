import { DEFAULT_CONFIG } from "@peep/backend/alert-service";
import { createSandbox } from "@peep/backend/sandbox";
import type { Feed, PeepBox } from "../transport.ts";

// The machinery behind the presentation: a clock that can pause and speed up,
// a backend for this one visitor, and a director that taps and types in the
// real apps the way a person would.

export type Seat = "patient" | "caregiver" | "hospital";
export const SEATS: Seat[] = ["patient", "caregiver", "hospital"];

const tick = (ms = 40) => new Promise<void>((done) => setTimeout(done, ms));

/** Time for the backend and all three screens. Rate 0 holds it still, 12 makes a minute take five seconds. */
export class StageClock {
  private base = Date.now();
  private at = performance.now();
  private rate = 1;
  private timers = new Set<{ due: number; fn: () => void }>();
  private id = window.setInterval(() => this.fire(), 80);

  now = (): number => Math.round(this.base + (performance.now() - this.at) * this.rate);

  setRate(rate: number): void {
    this.base = this.now();
    this.at = performance.now();
    this.rate = rate;
  }

  jump(ms: number): void {
    this.base += ms;
    this.fire();
  }

  after = (ms: number, fn: () => void): (() => void) => {
    const timer = { due: this.now() + ms, fn };
    this.timers.add(timer);
    return () => this.timers.delete(timer);
  };

  private fire(): void {
    const now = this.now();
    for (const t of [...this.timers].sort((a, b) => a.due - b.due)) {
      if (t.due > now) break;
      this.timers.delete(t);
      t.fn();
    }
  }

  dispose(): void {
    clearInterval(this.id);
    this.timers.clear();
  }
}

export interface StageBox extends PeepBox {
  /** Resolves true once the open alert has been passed on to the hospital. */
  escalated(): boolean;
}

export function createBox(clock: StageClock): StageBox {
  const sandbox = createSandbox({ clock, scheduler: clock, config: DEFAULT_CONFIG });
  let escalated = false;
  sandbox.onAlert((e) => {
    if (e.type === "alert_created") escalated = false;
    if (e.type === "alert_escalated") escalated = true;
  });
  return {
    escalated: () => escalated,
    async fetch(input, init) {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      const token = new Headers(init?.headers).get("authorization")?.replace(/^Bearer /, "");
      await tick(30);
      const { status, body } = sandbox.request(init?.method ?? "GET", url.pathname + url.search, token, init?.body ? JSON.parse(String(init.body)) : undefined);
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    },
    feed() {
      let open = true;
      const stops: (() => void)[] = [];
      const feed: Feed = {
        on(event, fn) {
          if (event === "connect") setTimeout(() => open && (fn as () => void)(), 0);
          if (event === "alert") stops.push(sandbox.onAlert((e) => open && fn(structuredClone(e) as never)));
        },
        close() {
          open = false;
          stops.forEach((stop) => stop());
        },
      };
      return feed;
    },
  };
}

type FrameWindow = Window & typeof globalThis;
const windowOf = (f: HTMLIFrameElement | null) => (f?.contentWindow ?? null) as FrameWindow | null;

/** Put a loaded app on stage time. */
export function setFrameClock(frame: HTMLIFrameElement, clock: StageClock): void {
  const win = windowOf(frame);
  if (!win) return;
  const Real = win.Date;
  win.Date = class extends Real {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [clock.now()]) as [number]));
    }
    static override now(): number {
      return clock.now();
    }
  } as DateConstructor;
}

/** Phones show no scrollbars, and at this size the board's would only be clutter. Scrolling still works. */
export function hideFrameScrollbars(frame: HTMLIFrameElement): void {
  const doc = frame.contentDocument;
  if (!doc) return;
  const style = doc.createElement("style");
  style.textContent = "* { scrollbar-width: none } *::-webkit-scrollbar { display: none }";
  doc.head.append(style);
}

/** While the director drives, apps may not take focus: it would scroll the page and open phone keyboards. */
export function setFrameFocus(frame: HTMLIFrameElement | null, allowed: boolean): void {
  const proto = windowOf(frame)?.HTMLElement.prototype as (HTMLElement & { peepFocus?: HTMLElement["focus"] }) | undefined;
  if (!proto) return;
  proto.peepFocus ??= proto.focus;
  proto.focus = allowed ? proto.peepFocus : () => {};
}

export interface Pointer {
  seat: Seat;
  x: number;
  y: number;
  down: boolean;
  label?: string;
}

/** Thrown inside a running script when it is stopped, so it unwinds. */
export class Stopped extends Error {}

/** What to act on: the words on a control, or a CSS selector, or both. */
export type Target = string | { css: string; text?: string };

const CONTROLS = 'button, [role="button"], [role="tab"], label';
const visible = (el: Element) => el.getClientRects().length > 0;
const enabled = (el: Element) => !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true";
const wordsOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();

export class Director {
  paused = false;
  skipping = false; // run without pauses, to reach a later step
  private stopped = false;
  private frames: Record<Seat, HTMLIFrameElement | null>;
  private point: (p: Pointer | null) => void;

  constructor(frames: Record<Seat, HTMLIFrameElement | null>, point: (p: Pointer | null) => void) {
    this.frames = frames;
    this.point = point;
  }

  stop(): void {
    this.stopped = true;
  }

  /** One short beat. Holds here while paused. */
  async beat(ms = 40): Promise<void> {
    do {
      await tick(ms);
      if (this.stopped) throw new Stopped();
    } while (this.paused && !this.skipping);
  }

  async wait(ms: number): Promise<void> {
    let left = ms;
    while (left > 0 && !this.skipping) {
      const t = performance.now();
      await this.beat();
      if (!this.paused) left -= Math.min(200, performance.now() - t);
    }
  }

  async until<T>(what: string, read: () => T | null | undefined | false, timeout = 12_000): Promise<T> {
    let spent = 0;
    for (;;) {
      const value = read();
      if (value) return value;
      if (spent > timeout) throw new Error(`Timed out: ${what}`);
      const t = performance.now();
      await this.beat();
      spent += Math.min(200, performance.now() - t);
    }
  }

  private doc(seat: Seat): Document | null {
    return this.frames[seat]?.contentDocument ?? null;
  }

  shows(seat: Seat, text: string): boolean {
    return this.textOf(seat).includes(text);
  }

  textOf(seat: Seat): string {
    return this.doc(seat)?.body?.textContent ?? ""; // no body yet while an app loads
  }

  private find(seat: Seat, target: Target): Promise<HTMLElement> {
    const name = typeof target === "string" ? target : target.css;
    return this.until(`${seat}: ${name}`, () => {
      const doc = this.doc(seat);
      if (!doc) return null;
      const all = [...doc.querySelectorAll<HTMLElement>(typeof target === "string" ? CONTROLS : target.css)].filter((el) => visible(el) && enabled(el));
      if (typeof target !== "string") return all.find((el) => !target.text || wordsOf(el) === target.text);
      return all.find((el) => wordsOf(el) === target) ?? all.filter((el) => wordsOf(el).includes(target)).pop();
    });
  }

  /** Bring a control to the middle of its own app without moving the page around it. */
  private async reveal(el: HTMLElement): Promise<void> {
    const win = el.ownerDocument.defaultView!;
    const page = el.ownerDocument.scrollingElement;
    let moved = false;
    // A control in a pinned bar stays put when the page scrolls, so do not chase it.
    let pinned = false;
    for (let up: Element | null = el; up; up = up.parentElement) pinned ||= /sticky|fixed/.test(win.getComputedStyle(up).position);
    const margin = pinned ? 0 : 72;
    for (let box = el.parentElement; box; box = box.parentElement) {
      const isPage = box === page;
      const scrolls = isPage || /auto|scroll/.test(win.getComputedStyle(box).overflowY);
      if (!scrolls || box.scrollHeight <= box.clientHeight + 1) continue;
      const r = el.getBoundingClientRect();
      const top = isPage ? 0 : box.getBoundingClientRect().top;
      const height = isPage ? win.innerHeight : box.clientHeight;
      if (r.top >= top + margin && r.bottom <= top + height - margin) continue;
      box.scrollBy({ top: r.top + r.height / 2 - (top + height / 2), behavior: this.skipping ? "instant" : "smooth" });
      moved = true;
    }
    if (!moved) return;
    await this.wait(200);
    for (let last = NaN, i = 0; i < 30 && !this.skipping; i++) {
      const y = el.getBoundingClientRect().top;
      if (y === last) return; // the scroll has come to rest
      last = y;
      await this.beat(60);
    }
  }

  /** Scroll an app back to its start, where the result of a tap shows. */
  top(seat: Seat): void {
    this.doc(seat)?.defaultView?.scrollTo({ top: 0, behavior: this.skipping ? "instant" : "smooth" });
  }

  private aim(seat: Seat, el: HTMLElement, down: boolean, label?: string): void {
    const r = el.getBoundingClientRect();
    this.point({ seat, x: r.left + r.width / 2, y: r.top + r.height / 2, down, label });
  }

  async tap(seat: Seat, target: Target, label?: string): Promise<void> {
    const el = await this.find(seat, target);
    if (!this.skipping) {
      await this.reveal(el);
      this.aim(seat, el, false, label);
      await this.wait(label ? 1000 : 650);
      this.aim(seat, el, true, label);
      await this.wait(170);
    }
    el.click();
    if (!this.skipping) await this.wait(260);
    this.point(null);
  }

  pressIfShown(seat: Seat, start: string): void {
    const all = this.doc(seat)?.querySelectorAll<HTMLElement>("button") ?? [];
    [...all].find((el) => visible(el) && wordsOf(el).startsWith(start))?.click();
  }

  /** Type into the nth visible text box of an app. */
  async type(seat: Seat, index: number, text: string): Promise<void> {
    const el = await this.until(`${seat}: text box ${index}`, () => [...(this.doc(seat)?.querySelectorAll("input") ?? [])].filter(visible)[index]);
    const win = el.ownerDocument.defaultView as FrameWindow;
    const write = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value")!.set!;
    const put = (value: string) => {
      write.call(el, value);
      el.dispatchEvent(new win.Event("input", { bubbles: true }));
    };
    if (this.skipping) return put(text);
    await this.reveal(el);
    this.aim(seat, el, true);
    for (let i = 1; i <= text.length; i++) {
      put(text.slice(0, i));
      await this.wait(text.length > 12 ? 38 : 65);
    }
    if (this.skipping) put(text);
    await this.wait(200);
    this.point(null);
  }
}
