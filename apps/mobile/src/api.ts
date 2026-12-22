import type { Alert, Role, SensorSample } from "@peep/types";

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

async function post<T>(path: string, token: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    // Fastify rejects an empty body that is declared as JSON (400).
    headers: { ...(body ? { "content-type": "application/json" } : {}), authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

export async function login(username: string, password: string): Promise<Session> {
  const res = await fetch(`${API_URL}/auth/login`, {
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

export const ackAlert = (token: string, alertId: string) => post<Alert>(`/alerts/${alertId}/ack`, token);

export async function caregiverAlerts(token: string): Promise<Alert[]> {
  const res = await fetch(`${API_URL}/caregiver/alerts`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<Alert[]>;
}

export async function getSignal(token: string, patientId: string): Promise<PatientSignal> {
  const res = await fetch(`${API_URL}/patients/${patientId}/signal`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<PatientSignal>;
}
