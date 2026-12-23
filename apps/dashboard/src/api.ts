import type {
  Alert,
  AlertOutcome,
  CareCategory,
  DependencyLevel,
  Fatigue,
  JawControl,
  LocationType,
  PatientProfile,
  Role,
  SensorSample,
} from "@peep/types";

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
  sampleRateHz: number;
  durationMs: number;
  amplitudeThreshold: number;
  releaseThreshold: number;
  samples: SensorSample[];
  events: SignalEvent[];
  help: { matched: boolean; patternId: string; at?: number; events?: SignalEvent[] };
}

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export interface Session {
  token: string;
  user: { userId: string; role: Role };
}

async function req<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      // Fastify rejects an empty body that is declared as JSON (400).
      ...(init.body ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

export async function login(username: string, password: string): Promise<Session> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error("Sai tài khoản hoặc mật khẩu");
  return res.json() as Promise<Session>;
}

export const listAlerts = (token: string) => req<Alert[]>("/alerts", token);
export const listPatients = (token: string) => req<PatientProfile[]>("/patients", token);
export interface ChatReply {
  answer: string;
  source: "faq" | "model" | "guard" | "talk";
  suggestions: string[];
}

export const askPeep = (token: string, message: string) =>
  req<ChatReply>("/chat", token, { method: "POST", body: JSON.stringify({ message }) });

export const ackAlert = (token: string, id: string) => req<Alert>(`/alerts/${id}/ack`, token, { method: "POST" });
export const arriveAlert = (token: string, id: string) => req<Alert>(`/alerts/${id}/arrive`, token, { method: "POST" });
export const dispatchAlert = (token: string, id: string) => req<Alert>(`/alerts/${id}/dispatch`, token, { method: "POST" });
export const resolveAlert = (token: string, id: string, outcome: AlertOutcome) =>
  req<Alert>(`/alerts/${id}/resolve`, token, { method: "POST", body: JSON.stringify({ outcome }) });
export const getSignal = (token: string, patientId: string) =>
  req<PatientSignal>(`/patients/${patientId}/signal`, token);

export interface NewPatientInput {
  displayName: string;
  careCategory: CareCategory;
  dependencyLevel: DependencyLevel;
  locationType: LocationType;
  involuntaryJawActivity: boolean;
  jawControl: JawControl;
  fatigue: Fatigue;
  conditions: string[];
  location: { ward?: string; room?: string; address?: string };
}

export const createPatient = (token: string, input: NewPatientInput) =>
  req<PatientProfile>("/patients", token, { method: "POST", body: JSON.stringify(input) });
