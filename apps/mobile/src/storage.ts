import { Platform } from "react-native";
import type { Session } from "./api";
import { boxed } from "./transport";

// Remember the login across restarts: expo-secure-store on phones (encrypted),
// sessionStorage on web (secure store has no web backend). Lost on restart only
// on web, which is where the demo runs.
const KEY = "peep.session";

export interface Stored {
  session: Session;
  role: "patient" | "caregiver";
}

async function secure() {
  return import("expo-secure-store");
}

export async function saveSession(value: Stored): Promise<void> {
  if (boxed) return;
  const json = JSON.stringify(value);
  if (Platform.OS === "web") {
    try {
      sessionStorage.setItem(KEY, json);
    } catch {
      /* private mode */
    }
    return;
  }
  await (await secure()).setItemAsync(KEY, json);
}

export async function loadSession(): Promise<Stored | null> {
  if (boxed) return null;
  let json: string | null = null;
  if (Platform.OS === "web") {
    try {
      json = sessionStorage.getItem(KEY);
    } catch {
      json = null;
    }
  } else {
    json = await (await secure()).getItemAsync(KEY);
  }
  if (!json) return null;
  try {
    return JSON.parse(json) as Stored;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  if (boxed) return;
  if (Platform.OS === "web") {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    return;
  }
  await (await secure()).deleteItemAsync(KEY);
}
