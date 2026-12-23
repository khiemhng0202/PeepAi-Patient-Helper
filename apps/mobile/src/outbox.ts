import type { NeedDetailId, NeedId } from "@peep/types";

// A call for help that has not reached the server yet. It is kept on the phone and sent again
// until it gets through: a reload or a dead network must never lose it.

export interface Pending {
  at: number;
  need?: NeedId;
  detail?: NeedDetailId;
}

/** Older than this, the patient has surely been seen to; do not wake everybody for it. */
export const KEEP_MS = 30 * 60_000;

/** Kept from before a reload? Anything unreadable counts as no call. */
export function restore(saved: unknown, now: number): Pending | null {
  const p = saved as Pending | null;
  if (!p || typeof p.at !== "number" || p.at > now + 60_000 || now - p.at > KEEP_MS) return null;
  return { at: p.at, ...(p.need && { need: p.need }), ...(p.detail && { detail: p.detail }) };
}

/** Pressing again keeps the first time and the latest need. */
export function merge(old: Pending | null, now: number, need?: NeedId, detail?: NeedDetailId): Pending {
  if (need) return { at: old?.at ?? now, need, ...(detail && { detail }) };
  return old ?? { at: now };
}

/** Worth sending again? The server said no (4xx) is final; no answer, or a broken server, is not. */
export function willRetry(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status !== "number" || status >= 500 || status === 408 || status === 429;
}
