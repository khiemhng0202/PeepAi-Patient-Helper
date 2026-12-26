import { io } from "socket.io-client";

// How the dashboard reaches its backend. Normally the network. Inside the
// presentation at /play (address ends in ?box) the page around it holds a
// backend of its own; see demo/stage.ts and apps/mobile/src/transport.ts.

export interface Feed {
  on(event: string, fn: (payload: never) => void): unknown;
  close(): unknown;
}
export interface PeepBox {
  fetch: typeof fetch;
  feed(token: string): Feed;
}

function findBox(): PeepBox | null {
  if (!new URLSearchParams(window.location.search).has("box")) return null;
  try {
    return (window.parent as Window & { peepBox?: PeepBox }).peepBox ?? null;
  } catch {
    return null; // framed by another site: its page is off limits, use the network
  }
}

const box = findBox();

export const http: typeof fetch = (input, init) => (box ? box.fetch(input, init) : fetch(input, init));

export const openFeed = (url: string, token: string): Feed =>
  box ? box.feed(token) : (io(url, { transports: ["websocket", "polling"], auth: { token } }) as Feed);
