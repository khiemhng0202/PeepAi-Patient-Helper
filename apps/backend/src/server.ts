import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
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
  SensorHealth,
} from "@peep/types";
import {
  defaultCalibration,
  deriveConfig,
  detect,
  generateDeliberate,
  generateScenario,
  getPreset,
  recommendPattern,
  type ScenarioName,
} from "@peep/core";
import type { AlertService } from "./domain/alert-service.ts";
import type { Repository } from "./domain/ports.ts";
import {
  MOCK_USERS,
  RateLimiter,
  hashPassword,
  normalizePhone,
  signToken,
  sixDigitCode,
  verify,
  verifyPassword,
  type AuthUser,
} from "./auth.ts";

export interface ServerDeps {
  service: AlertService;
  repo: Repository;
  secret: string;
}

const PAIR_CODE_TTL_MS = 10 * 60_000;
const STAFF: Role[] = ["dispatcher", "nurse", "doctor"];

function getUser(req: FastifyRequest, secret: string): AuthUser | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return verify(header.slice(7), secret);
}

interface NewPatientBody {
  displayName?: string;
  careCategory?: CareCategory;
  dependencyLevel?: DependencyLevel;
  locationType?: LocationType;
  conditions?: string[];
  involuntaryJawActivity?: boolean;
  jawControl?: JawControl;
  fatigue?: Fatigue;
  location?: { ward?: string; room?: string; address?: string };
  emergencyContacts?: { name: string; phone: string }[];
}

/** One place both /patients and /caregiver/patients build a patient and run the recommender. */
function createPatient(repo: Repository, b: NewPatientBody, caregiverIds: string[]): PatientProfile {
  const patient: PatientProfile = {
    id: `p-${crypto.randomUUID().slice(0, 8)}`,
    displayName: (b.displayName ?? "").trim(),
    careCategory: b.careCategory ?? "rehab",
    dependencyLevel: b.dependencyLevel ?? "standard",
    locationType: b.locationType ?? "ward",
    conditions: b.conditions ?? [],
    involuntaryJawActivity: b.involuntaryJawActivity ?? false,
    jawControl: b.jawControl ?? "normal",
    fatigue: b.fatigue ?? "normal",
    hospitalId: "h-1",
    caregiverIds,
    emergencyContacts: b.emergencyContacts ?? [],
    location: b.location ?? {},
    helpPatternId: "",
    cancelPatternId: "",
    calibration: defaultCalibration(),
  };
  const s = recommendPattern(patient);
  patient.helpPatternId = s.helpPatternId;
  patient.cancelPatternId = s.cancelPatternId;
  repo.addPatient(patient);
  return patient;
}

export async function buildApp(deps: ServerDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });
  const loginLimiter = new RateLimiter();
  const pairLimiter = new RateLimiter();

  const requireRole = (...roles: Role[]) => {
    return async (req: FastifyRequest, reply: FastifyReply) => {
      const user = getUser(req, deps.secret);
      if (!user) return reply.code(401).send({ error: "unauthorized" });
      if (roles.length && !roles.includes(user.role)) return reply.code(403).send({ error: "forbidden" });
      (req as FastifyRequest & { user: AuthUser }).user = user;
    };
  };
  const userOf = (req: FastifyRequest): AuthUser => (req as FastifyRequest & { user: AuthUser }).user;

  const nameOf = (userId: string): string | undefined => {
    const acct = deps.repo.getAccountById(userId);
    if (acct) return acct.displayName;
    return Object.entries(MOCK_USERS).find(([, v]) => v.user.userId === userId)?.[0];
  };
  const roleOf = (userId: string): Role | undefined => {
    const acct = deps.repo.getAccountById(userId);
    if (acct) return acct.role;
    return Object.values(MOCK_USERS).find((v) => v.user.userId === userId)?.user.role;
  };

  // The patient this request may touch. A patient only ever reaches their own
  // linked record; a caregiver only a linked patient; staff reach the id given.
  // Never trust a patient id sent by the phone.
  const resolvePatientId = (user: AuthUser, urlId?: string): { id: string } | { code: number } => {
    if (user.role === "patient") {
      const pid = deps.repo.patientIdForUser(user.userId);
      if (!pid || (urlId && urlId !== pid)) return { code: 403 }; // never act on another patient
      return { id: pid };
    }
    if (user.role === "family_caregiver") {
      if (!urlId) return { code: 400 };
      return deps.repo.getPatient(urlId)?.caregiverIds.includes(user.userId) ? { id: urlId } : { code: 403 };
    }
    if (!urlId) return { code: 400 };
    return { id: urlId };
  };

  const withHealth = (p: PatientProfile) => ({ ...p, sensorHealth: deps.repo.getSensorHealth(p.id) ?? null });

  app.get("/health", async () => ({ ok: true }));

  // ---------- auth ----------
  app.post("/auth/login", async (req, reply) => {
    const b = (req.body ?? {}) as { username?: string; phone?: string; password?: string };
    const identifier = (b.username ?? b.phone ?? "").trim();
    const password = b.password ?? "";
    const keys = [`login:id:${normalizePhone(identifier) || identifier}`, `login:ip:${req.ip}`];
    if (keys.some((k) => !loginLimiter.allow(k))) return reply.code(429).send({ error: "too many attempts, try again later" });

    const mock = MOCK_USERS[identifier];
    if (mock && mock.password === password) {
      keys.forEach((k) => loginLimiter.reset(k));
      return { token: signToken(mock.user, deps.secret, "12h"), user: mock.user };
    }
    const acct = deps.repo.getAccountByPhone(normalizePhone(identifier));
    if (acct?.passwordHash && verifyPassword(password, acct.passwordHash)) {
      keys.forEach((k) => loginLimiter.reset(k));
      const user: AuthUser = { userId: acct.userId, role: acct.role };
      return { token: signToken(user, deps.secret, "12h"), user };
    }
    keys.forEach((k) => loginLimiter.fail(k));
    return reply.code(401).send({ error: "invalid credentials" });
  });

  // Registration only ever creates a family_caregiver.
  app.post("/auth/register", async (req, reply) => {
    const b = (req.body ?? {}) as { displayName?: string; phone?: string; password?: string };
    const displayName = (b.displayName ?? "").trim();
    const phone = normalizePhone(b.phone ?? "");
    const password = b.password ?? "";
    if (!displayName) return reply.code(400).send({ error: "Hãy nhập tên.", field: "displayName" });
    if (phone.replace(/\D/g, "").length < 9) return reply.code(400).send({ error: "Số điện thoại không hợp lệ.", field: "phone" });
    if (password.length < 8) return reply.code(400).send({ error: "Mật khẩu cần ít nhất 8 ký tự.", field: "password" });
    if (deps.repo.getAccountByPhone(phone)) return reply.code(409).send({ error: "Số điện thoại đã được dùng.", field: "phone" });

    const user: AuthUser = { userId: `u-care-${crypto.randomUUID().slice(0, 8)}`, role: "family_caregiver" };
    deps.repo.addAccount({ ...user, displayName, phone, passwordHash: hashPassword(password) });
    return reply.code(201).send({ token: signToken(user, deps.secret, "12h"), user });
  });

  // Redeem a pairing code for a 90-day patient session (the patient cannot log in alone).
  app.post("/auth/pair", async (req, reply) => {
    const { code } = (req.body ?? {}) as { code?: string };
    const key = `pair:ip:${req.ip}`;
    if (!pairLimiter.allow(key)) return reply.code(429).send({ error: "too many attempts, try again later" });
    const patientId = deps.repo.redeemPairCode((code ?? "").trim(), Date.now());
    if (!patientId) {
      pairLimiter.fail(key);
      return reply.code(401).send({ error: "Mã không đúng hoặc đã hết hạn." });
    }
    const patient = deps.repo.getPatient(patientId);
    if (!patient) return reply.code(404).send({ error: "unknown patient" });
    pairLimiter.reset(key);
    const user: AuthUser = { userId: `u-pat-${crypto.randomUUID().slice(0, 8)}`, role: "patient" };
    deps.repo.linkPatientUser(user.userId, patientId);
    return { token: signToken(user, deps.secret, "90d"), user, patient: withHealth(patient) };
  });

  // ---------- me ----------
  app.get("/me", { preHandler: requireRole() }, async (req) => {
    const user = userOf(req);
    const account = { userId: user.userId, role: user.role, displayName: nameOf(user.userId) ?? "" };
    if (user.role === "patient") {
      const pid = deps.repo.patientIdForUser(user.userId);
      const patient = pid ? deps.repo.getPatient(pid) : undefined;
      return { account, patient: patient ? withHealth(patient) : null };
    }
    if (user.role === "family_caregiver") {
      return { account, patients: deps.repo.caregiverPatients(user.userId).map(withHealth) };
    }
    return { account };
  });

  // The patient's open or most recent alert, plus who answered.
  app.get("/me/alert", { preHandler: requireRole("patient") }, async (req) => {
    const pid = deps.repo.patientIdForUser(userOf(req).userId);
    if (!pid) return { alert: null };
    const alert = deps.repo.getOpenAlertForPatient(pid) ?? deps.repo.mostRecentAlertForPatient(pid) ?? null;
    let answeredBy: { name?: string; role?: Role; at: number } | null = null;
    if (alert?.acknowledgedByUserId && alert.acknowledgedAt != null) {
      answeredBy = { name: nameOf(alert.acknowledgedByUserId), role: roleOf(alert.acknowledgedByUserId), at: alert.acknowledgedAt };
    }
    return { alert, answeredBy };
  });

  // ---------- patients ----------
  app.get("/patients", { preHandler: requireRole(...STAFF) }, async () => deps.repo.listPatients().map(withHealth));

  app.post("/patients", { preHandler: requireRole(...STAFF) }, async (req, reply) => {
    const b = (req.body ?? {}) as NewPatientBody;
    if (!b.displayName?.trim()) return reply.code(400).send({ error: "displayName required" });
    return reply.code(201).send(createPatient(deps.repo, b, ["u-care1"]));
  });

  // A caregiver adds a patient linked to themselves.
  app.post("/caregiver/patients", { preHandler: requireRole("family_caregiver") }, async (req, reply) => {
    const b = (req.body ?? {}) as NewPatientBody;
    if (!b.displayName?.trim()) return reply.code(400).send({ error: "Hãy nhập tên bệnh nhân.", field: "displayName" });
    return reply.code(201).send(createPatient(deps.repo, b, [userOf(req).userId]));
  });

  // A one-time 6-digit code for the patient's phone, valid 10 minutes.
  app.post("/caregiver/patients/:id/pair-code", { preHandler: requireRole("family_caregiver") }, async (req, reply) => {
    const r = resolvePatientId(userOf(req), (req.params as { id: string }).id);
    if ("code" in r) return reply.code(r.code).send({ error: "forbidden" });
    const code = sixDigitCode();
    const expiresAt = Date.now() + PAIR_CODE_TTL_MS;
    deps.repo.savePairCode(r.id, code, expiresAt);
    return { code, expiresAt };
  });

  // ---------- alerts ----------
  app.get("/alerts", { preHandler: requireRole(...STAFF) }, async () => deps.repo.listAlerts());

  app.get("/caregiver/alerts", { preHandler: requireRole("family_caregiver") }, async (req) => {
    const mine = new Set(deps.repo.caregiverPatients(userOf(req).userId).map((p) => p.id));
    return deps.repo.listAlerts().filter((a) => mine.has(a.patientId));
  });

  app.post("/patients/:id/help", { preHandler: requireRole("patient", "dispatcher") }, async (req, reply) => {
    const r = resolvePatientId(userOf(req), (req.params as { id: string }).id);
    if ("code" in r) return reply.code(r.code).send({ error: "forbidden" });
    return deps.service.onHelpDetected(r.id);
  });

  app.post("/patients/:id/simulate", { preHandler: requireRole("patient", "dispatcher", "family_caregiver") }, async (req, reply) => {
    const r = resolvePatientId(userOf(req), (req.params as { id: string }).id);
    if ("code" in r) return reply.code(r.code).send({ error: "forbidden" });
    const { scenario } = (req.body ?? {}) as { scenario?: ScenarioName | "help" };
    const patient = deps.repo.getPatient(r.id);
    if (!patient) return reply.code(404).send({ error: "unknown patient" });
    const helpPattern = getPreset(patient.helpPatternId);
    const samples = !scenario || scenario === "help" ? generateDeliberate(helpPattern) : generateScenario(scenario);
    if (samples.length === 0) {
      const health: SensorHealth = { connected: false, batteryPct: null, lastSampleT: null };
      deps.repo.saveSensorHealth(r.id, health);
      deps.service.onDeviceHealth(r.id, health);
      return { helpDetected: false, disconnected: true };
    }
    const cfg = deriveConfig(patient.calibration);
    const res = detect(samples, cfg, helpPattern, getPreset(patient.cancelPatternId));
    if (res.help.matched) return { helpDetected: true, alertId: deps.service.onHelpDetected(r.id).id };
    return { helpDetected: false };
  });

  // view=live follows the dashboard rule (flat when calm, spikes while calling);
  // view=pattern always shows the patient's own gesture as a lesson.
  app.get("/patients/:id/signal", { preHandler: requireRole(...STAFF, "patient", "family_caregiver") }, async (req, reply) => {
    const r = resolvePatientId(userOf(req), (req.params as { id: string }).id);
    if ("code" in r) return reply.code(r.code).send({ error: "forbidden" });
    const patient = deps.repo.getPatient(r.id);
    if (!patient) return reply.code(404).send({ error: "unknown patient" });
    const { view } = (req.query ?? {}) as { view?: "live" | "pattern" };
    const help = getPreset(patient.helpPatternId);
    const calling = !!deps.repo.getOpenAlertForPatient(r.id);
    const teaching = view === "pattern";
    const samples = teaching || calling ? generateDeliberate(help) : generateScenario("idle", { durationMs: 6000 });
    const cfg = deriveConfig(patient.calibration);
    const res = detect(samples, cfg, help, getPreset(patient.cancelPatternId));
    return {
      patientId: r.id,
      helpPatternId: patient.helpPatternId,
      sampleRateHz: 100,
      durationMs: samples.length ? samples[samples.length - 1]!.t : 0,
      amplitudeThreshold: cfg.amplitudeThreshold,
      releaseThreshold: cfg.releaseThreshold,
      samples,
      events: res.events,
      help: res.help,
      calling,
    };
  });

  app.post("/patients/:id/cancel", { preHandler: requireRole("patient", "dispatcher") }, async (req, reply) => {
    const r = resolvePatientId(userOf(req), (req.params as { id: string }).id);
    if ("code" in r) return reply.code(r.code).send({ error: "forbidden" });
    return deps.service.onCancelGesture(r.id) ?? { cancelled: false };
  });

  app.post("/patients/:id/health", { preHandler: requireRole("patient", "dispatcher") }, async (req, reply) => {
    const r = resolvePatientId(userOf(req), (req.params as { id: string }).id);
    if ("code" in r) return reply.code(r.code).send({ error: "forbidden" });
    const health = req.body as SensorHealth;
    deps.repo.saveSensorHealth(r.id, health);
    deps.service.onDeviceHealth(r.id, health);
    return { ok: true };
  });

  const canReachAlert = (user: AuthUser, alert: Alert | undefined): boolean => {
    if (!alert) return false;
    if (STAFF.includes(user.role)) return true;
    if (user.role === "family_caregiver") return !!deps.repo.getPatient(alert.patientId)?.caregiverIds.includes(user.userId);
    return false;
  };

  app.post("/alerts/:id/ack", { preHandler: requireRole("family_caregiver", ...STAFF) }, async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!canReachAlert(userOf(req), deps.repo.getAlert(id))) return reply.code(403).send({ error: "forbidden" });
    return deps.service.acknowledge(id, userOf(req).userId);
  });

  app.post("/alerts/:id/dispatch", { preHandler: requireRole(...STAFF) }, async (req) => {
    const { id } = req.params as { id: string };
    return deps.service.dispatch(id, userOf(req).userId);
  });

  app.post("/alerts/:id/resolve", { preHandler: requireRole(...STAFF) }, async (req) => {
    const { id } = req.params as { id: string };
    const { outcome } = (req.body ?? {}) as { outcome?: AlertOutcome };
    return deps.service.resolve(id, outcome ?? "test", userOf(req).userId);
  });

  return app;
}
