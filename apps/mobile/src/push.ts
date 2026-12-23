import { Platform } from "react-native";
import { pushKey, pushOff, pushOn } from "./api";
import { loadFlag, saveFlag } from "./voice";

// Alerts while the app is closed (web version). The browser keeps the subscription; the server
// keeps it in memory only, so it is sent again whenever the app opens or gets back online.

/* eslint-disable @typescript-eslint/no-explicit-any */
const w: any = Platform.OS === "web" && typeof window !== "undefined" ? window : null;
const FLAG = "pushOn";

export type PushState = "unsupported" | "homescreen" | "denied" | "off" | "on";

export const pushWanted = () => loadFlag(FLAG, false);

export function pushState(): PushState {
  if (!w) return "unsupported";
  const ios = /iPhone|iPad|iPod/.test(w.navigator.userAgent) || (w.navigator.platform === "MacIntel" && w.navigator.maxTouchPoints > 1);
  // On iPhone only an app added to the Home Screen may ring while closed.
  if (!w.PushManager || !w.Notification || !w.navigator.serviceWorker) return ios ? "homescreen" : "unsupported";
  if (w.Notification.permission === "denied") return "denied";
  return w.Notification.permission === "granted" && pushWanted() ? "on" : "off";
}

/** Start the background part and keep a copy of the app for when there is no network. */
export async function startWorker(): Promise<void> {
  if (!w?.navigator?.serviceWorker || !w.isSecureContext) return;
  try {
    const link = w.document.createElement("link");
    link.rel = "manifest";
    link.href = "manifest.json";
    const touch = w.document.createElement("link");
    touch.rel = "apple-touch-icon";
    touch.href = "icon-192.png";
    w.document.head.append(link, touch);
    const reg = await w.navigator.serviceWorker.register("sw.js");
    await w.navigator.serviceWorker.ready;
    // The first visit loaded everything before the worker existed: copy it now.
    const c = await w.caches.open("peep-shell");
    const seen = (w.performance.getEntriesByType("resource") as { name: string }[]).map((r) => r.name).filter((u) => u.startsWith(w.location.origin));
    for (const url of new Set([reg.scope, ...seen])) if (!(await c.match(url))) await c.add(url).catch(() => {});
  } catch {
    /* works without it, only while open */
  }
}

const bytes = (s: string) => Uint8Array.from(w.atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch: string) => ch.charCodeAt(0));
const same = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((v, i) => v === b[i]);

/** Send this phone's address to the server. A server with a new key needs a new subscription. */
export async function syncPush(token: string): Promise<void> {
  const reg = await w.navigator.serviceWorker.ready;
  const key = bytes((await pushKey(token)).key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options?.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await pushOn(token, sub.endpoint);
}

/** Ask, then subscribe. Must start from a tap. */
export async function enablePush(token: string): Promise<PushState> {
  const p = await w.Notification.requestPermission();
  if (p !== "granted") return p === "denied" ? "denied" : "off";
  await syncPush(token);
  saveFlag(FLAG, true);
  return "on";
}

export async function disablePush(token: string): Promise<void> {
  if (!pushWanted()) return;
  saveFlag(FLAG, false);
  try {
    const sub = await (await w.navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await sub.unsubscribe(); // first: even with no network, this phone stops ringing
    await pushOff(token, sub.endpoint);
  } catch {
    /* the server forgets it at the next try */
  }
}
