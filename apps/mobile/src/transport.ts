import { Platform } from "react-native";

// How the app reaches its backend. Normally the network. Inside the web
// presentation at /play (address ends in ?box) the page around it holds a
// backend of its own; see apps/dashboard/src/demo/stage.ts.

type Box = { fetch: typeof fetch };

function findBox(): Box | null {
  if (Platform.OS !== "web" || !new URLSearchParams(window.location.search).has("box")) return null;
  try {
    return (window.parent as Window & { peepBox?: Box }).peepBox ?? null;
  } catch {
    return null; // framed by another site: its page is off limits, use the network
  }
}

const box = findBox();

/** True in the presentation, where two phones share one tab and must not share a login. */
export const boxed = box !== null;

export const http: typeof fetch = (input, init) => (box ? box.fetch(input, init) : fetch(input, init));
