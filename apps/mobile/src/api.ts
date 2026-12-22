import type { Alert, NeedId, Role, SensorSample } from "@peep/types";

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

// Demo patients mirror the backend seed (patient role cannot list patients).
export const DEMO_PATIENTS = [
  { id: "p-ward-204", name: "Nguyễn Thị A", help: "Cắn hai lần", where: "Phòng 204 · Khoa 3" },
  { id: "p-home-brux", name: "Trần Văn B", help: "Cắn – dừng – cắn", where: "Quận 3, TP.HCM" },
  { id: "p-ward-211", name: "Lê Thị C", help: "Cắn – dừng – cắn", where: "Phòng 211 · Khoa 3" },
];

async function get<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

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

export const setNeed = (token: string, patientId: string, need: NeedId) =>
  post<Alert>(`/patients/${patientId}/need`, token, { need });

export const latestAlert = (token: string, patientId: string) => get<Alert | null>(`/patients/${patientId}/alert`, token);

export interface ChatReply {
  answer: string;
  source: "faq" | "model" | "guard";
  suggestions: string[];
}

export const askPeep = (token: string, message: string) => post<ChatReply>("/chat", token, { message });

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
