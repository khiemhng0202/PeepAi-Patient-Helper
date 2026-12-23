import { Platform } from "react-native";
import type { PatientWithHealth, Session } from "./api";
import { pushWanted } from "./push";

// Remember the login across restarts: expo-secure-store on phones (encrypted),
// sessionStorage on web (secure store has no web backend). Lost on restart only
// on web, which is where the demo runs. One exception: a caregiver who turned on alerts for a
// closed app stays signed in on this phone, or tapping the alert would open the login page.
const KEY = "peep.session";
const PATIENT = "peep.patient";

export interface Stored {
  session: Session;
  role: "patient" | "caregiver";
}

async function secure() {
  return import("expo-secure-store");
}

export async function saveSession(value: Stored): Promise<void> {
  const json = JSON.stringify(value);
  if (Platform.OS === "web") {
    try {
      sessionStorage.setItem(KEY, json);
      if (value.role === "caregiver" && pushWanted()) localStorage.setItem(KEY, json);
      else localStorage.removeItem(KEY);
    } catch {
      /* private mode */
    }
    return;
  }
  await (await secure()).setItemAsync(KEY, json);
}

export async function loadSession(): Promise<Stored | null> {
  let json: string | null = null;
  if (Platform.OS === "web") {
    try {
      json = sessionStorage.getItem(KEY) ?? (pushWanted() ? localStorage.getItem(KEY) : null);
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
  if (Platform.OS === "web") {
    try {
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(PATIENT);
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    return;
  }
  await (await secure()).deleteItemAsync(KEY);
}

/** The patient's own record, for this tab only: the call button must appear even when the server cannot be reached. */
export function keepPatient(p: PatientWithHealth): void {
  if (Platform.OS !== "web") return;
  try {
    sessionStorage.setItem(PATIENT, JSON.stringify(p));
  } catch {
    /* private mode */
  }
}
export function keptPatient(): PatientWithHealth | null {
  if (Platform.OS !== "web") return null;
  try {
    return JSON.parse(sessionStorage.getItem(PATIENT) ?? "null") as PatientWithHealth | null;
  } catch {
    return null;
  }
}
