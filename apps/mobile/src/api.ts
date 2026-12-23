import type { Alert, CareCategory, DependencyLevel, Fatigue, JawControl, LocationType, NeedDetailId, NeedId, PatientProfile, Role, SensorHealth, SensorSample } from "@peep/types";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000";

export interface SignalEvent {
  kind: "bite" | "hold";
  startT: number;
  endT: number;
  durationMs: number;
  peak: number;
}

export interface PatientSignal {
  patientId: string;
  helpPatternId: string;
  durationMs: number;
  amplitudeThreshold: number;
  releaseThreshold: number;
  samples: SensorSample[];
  events: SignalEvent[];
  help: { matched: boolean; patternId: string; at?: number; events?: SignalEvent[] };
}

export interface Session {
  token: string;
  user: { userId: string; role: Role };
}

export interface Contact {
  name: string;
  phone: string;
}

// The demo hospital all seeded patients belong to (seed uses hospitalId "h-1").
// Real numbers come from the backend once contacts are no longer demo-only.
const HOSPITAL: Contact = { name: "Trực bệnh viện", phone: "19001234" };

// Demo patients mirror the backend seed (patient role cannot list patients).
// `contacts` mirror each patient's emergencyContacts in seed.ts (synthetic numbers).
export const DEMO_PATIENTS = [
  { id: "p-ward-204", name: "Nguyễn Thị A", help: "Cắn hai lần", where: "Phòng 204 · Khoa 3", hospital: HOSPITAL, contacts: [{ name: "Con trai", phone: "090xxxxxxx" }] },
  { id: "p-home-brux", name: "Trần Văn B", help: "Cắn – dừng – cắn", where: "Quận 3, TP.HCM", hospital: HOSPITAL, contacts: [{ name: "Vợ", phone: "091xxxxxxx" }] },
  { id: "p-ward-211", name: "Lê Thị C", help: "Cắn – dừng – cắn", where: "Phòng 211 · Khoa 3", hospital: HOSPITAL, contacts: [] },
  { id: "p-icu-301", name: "Phạm Văn D", help: "Cắn hai lần", where: "Phòng 301 · Hồi sức", hospital: HOSPITAL, contacts: [{ name: "Con gái", phone: "092xxxxxxx" }] },
  { id: "p-home-eld", name: "Võ Thị E", help: "Cắn hai lần", where: "Quận 7, TP.HCM", hospital: HOSPITAL, contacts: [{ name: "Cháu", phone: "093xxxxxxx" }] },
  { id: "p-ward-208", name: "Đặng Văn F", help: "Cắn hai lần", where: "Phòng 208 · Khoa 2", hospital: HOSPITAL, contacts: [{ name: "Anh trai", phone: "094xxxxxxx" }] },
  { id: "p-home-frail", name: "Bùi Thị G", help: "Cắn – dừng – cắn", where: "Gò Vấp, TP.HCM", hospital: HOSPITAL, contacts: [{ name: "Con trai", phone: "095xxxxxxx" }] },
  { id: "p-ward-215", name: "Hoàng Văn H", help: "Cắn – dừng – cắn", where: "Phòng 215 · Thần kinh", hospital: HOSPITAL, contacts: [{ name: "Vợ", phone: "096xxxxxxx" }] },
];

/** fetch that gives up: on a dead network a call for help must fail in seconds, not hang. */
async function ask(url: string, init: RequestInit = {}, ms = 10_000): Promise<Response> {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: c.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function get<T>(path: string, token: string): Promise<T> {
  const res = await ask(`${API_URL}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

async function post<T>(path: string, token: string, body?: unknown): Promise<T> {
  const res = await ask(`${API_URL}${path}`, {
    method: "POST",
    // Fastify rejects an empty body that is declared as JSON (400).
    headers: { ...(body ? { "content-type": "application/json" } : {}), authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

export async function login(username: string, password: string): Promise<Session> {
  const res = await ask(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error("login failed");
  return res.json() as Promise<Session>;
}

export const simulate = (token: string, patientId: string, scenario: string) =>
  post<{ helpDetected: boolean; alertId?: string }>(`/patients/${patientId}/simulate`, token, { scenario });

export const cancelGesture = (token: string, patientId: string) =>
  post<unknown>(`/patients/${patientId}/cancel`, token);

export const setNeed = (token: string, patientId: string, need: NeedId, detail?: NeedDetailId) =>
  post<Alert>(`/patients/${patientId}/need`, token, { need, ...(detail && { detail }) });

export const latestAlert = (token: string, patientId: string) => get<Alert | null>(`/patients/${patientId}/alert`, token);

export interface ChatReply {
  answer: string;
  source: "faq" | "model" | "guard" | "talk";
  /** Someone may be in danger: offer to dial 115. */
  urgent?: boolean;
  /** The question was not understood. */
  unknown?: boolean;
  suggestions: string[];
}

export const askPeep = (token: string, message: string) => post<ChatReply>("/chat", token, { message });

export const ackAlert = (token: string, alertId: string) => post<Alert>(`/alerts/${alertId}/ack`, token);

export const arriveAlert = (token: string, alertId: string) => post<Alert>(`/alerts/${alertId}/arrive`, token);

export async function caregiverAlerts(token: string): Promise<Alert[]> {
  const res = await ask(`${API_URL}/caregiver/alerts`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<Alert[]>;
}

export async function getSignal(token: string, patientId: string, view?: "live" | "pattern"): Promise<PatientSignal> {
  const q = view ? `?view=${view}` : "";
  const res = await ask(`${API_URL}/patients/${patientId}/signal${q}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<PatientSignal>;
}

// ---------- accounts, pairing, me ----------

export type PatientWithHealth = PatientProfile & { sensorHealth: SensorHealth | null };

export interface Account {
  userId: string;
  role: Role;
  displayName: string;
}
export interface PatientMe {
  account: Account;
  patient: PatientWithHealth | null;
}
export interface CaregiverMe {
  account: Account;
  patients: PatientWithHealth[];
}
export interface AnsweredBy {
  name?: string;
  role?: Role;
  at: number;
}
export interface MyAlert {
  alert: Alert | null;
  answeredBy: AnsweredBy | null;
  arrivedBy?: AnsweredBy | null;
}

/** A failed request. `field` points the caregiver form at the bad input. */
export class ApiError extends Error {
  status: number;
  field?: string;
  constructor(status: number, message: string, field?: string) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

async function req<T>(path: string, init: RequestInit = {}, token?: string, ms?: number): Promise<T> {
  const res = await ask(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  }, ms);
  if (!res.ok) {
    let message = `${res.status}`;
    let field: string | undefined;
    try {
      const body = (await res.json()) as { error?: string; field?: string };
      if (body.error) message = body.error;
      field = body.field;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, message, field);
  }
  return res.json() as Promise<T>;
}

export const register = (displayName: string, phone: string, password: string): Promise<Session> =>
  req("/auth/register", { method: "POST", body: JSON.stringify({ displayName, phone, password }) });

export const pair = (code: string): Promise<Session & { patient: PatientWithHealth }> =>
  req("/auth/pair", { method: "POST", body: JSON.stringify({ code }) });

export const me = (token: string): Promise<PatientMe | CaregiverMe> => req("/me", {}, token);
export const myAlert = (token: string): Promise<MyAlert> => req("/me/alert", {}, token);
export const callHelp = (token: string, patientId: string): Promise<Alert> =>
  req(`/patients/${patientId}/help`, { method: "POST" }, token, 6000);
export const pairCode = (token: string, patientId: string): Promise<{ code: string; expiresAt: number }> =>
  req(`/caregiver/patients/${patientId}/pair-code`, { method: "POST" }, token);

export interface NewPatientInput {
  displayName: string;
  careCategory?: CareCategory;
  dependencyLevel?: DependencyLevel;
  locationType?: LocationType;
  conditions?: string[];
  involuntaryJawActivity?: boolean;
  jawControl?: JawControl;
  fatigue?: Fatigue;
  location?: { ward?: string; room?: string; address?: string };
  emergencyContacts?: Contact[];
}
export const createCaregiverPatient = (token: string, input: NewPatientInput): Promise<PatientProfile> =>
  req("/caregiver/patients", { method: "POST", body: JSON.stringify(input) }, token);

// Alerts while the app is closed.
export const pushKey = (token: string): Promise<{ key: string }> => req("/push/key", {}, token);
const pushPost = <T,>(path: string, token: string, body: unknown): Promise<T> => req(path, { method: "POST", body: JSON.stringify(body) }, token);
export const pushOn = (token: string, endpoint: string) => pushPost<{ ok: boolean }>("/me/push", token, { endpoint });
export const pushOff = (token: string, endpoint: string) => pushPost<{ ok: boolean }>("/me/push/remove", token, { endpoint });
export const pushTest = (token: string) => pushPost<{ sent: number }>("/me/push/test", token, {});
