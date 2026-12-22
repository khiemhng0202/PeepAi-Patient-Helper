import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import type {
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
import { login, verify, type AuthUser } from "./auth.ts";

export interface ServerDeps {
  service: AlertService;
  repo: Repository;
  secret: string;
}

function getUser(req: FastifyRequest, secret: string): AuthUser | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return verify(header.slice(7), secret);
}

export async function buildApp(deps: ServerDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });

  const requireRole = (...roles: Role[]) => {
    return async (req: FastifyRequest, reply: FastifyReply) => {
      const user = getUser(req, deps.secret);
      if (!user) return reply.code(401).send({ error: "unauthorized" });
      if (roles.length && !roles.includes(user.role)) return reply.code(403).send({ error: "forbidden" });
      (req as FastifyRequest & { user: AuthUser }).user = user;
    };
  };
  const userOf = (req: FastifyRequest): AuthUser => (req as FastifyRequest & { user: AuthUser }).user;

  app.get("/health", async () => ({ ok: true }));

  app.post("/auth/login", async (req, reply) => {
    const { username, password } = (req.body ?? {}) as { username?: string; password?: string };
    const res = login(username ?? "", password ?? "", deps.secret);
    if (!res) return reply.code(401).send({ error: "invalid credentials" });
    return res;
  });

  app.get("/patients", { preHandler: requireRole("dispatcher", "nurse", "doctor") }, async () =>
    deps.repo.listPatients(),
  );

  // Add a patient to the roster. VNPT AI picks the HELP/cancel pattern from the
  // profile; the pattern still needs clinician approval before it goes live.
  app.post("/patients", { preHandler: requireRole("dispatcher", "nurse", "doctor") }, async (req, reply) => {
    const b = (req.body ?? {}) as {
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
    };
    if (!b.displayName?.trim()) return reply.code(400).send({ error: "displayName required" });
    const patient: PatientProfile = {
      id: `p-${crypto.randomUUID().slice(0, 8)}`,
      displayName: b.displayName.trim(),
      careCategory: b.careCategory ?? "rehab",
      dependencyLevel: b.dependencyLevel ?? "standard",
      locationType: b.locationType ?? "ward",
      conditions: b.conditions ?? [],
      involuntaryJawActivity: b.involuntaryJawActivity ?? false,
      jawControl: b.jawControl ?? "normal",
      fatigue: b.fatigue ?? "normal",
      hospitalId: "h-1",
      caregiverIds: ["u-care1"],
      emergencyContacts: b.emergencyContacts ?? [],
      location: b.location ?? {},
      helpPatternId: "",
      cancelPatternId: "",
      calibration: defaultCalibration(),
    };
    const s = recommendPattern(patient);
    patient.helpPatternId = s.helpPatternId;
    patient.cancelPatternId = s.cancelPatternId;
    deps.repo.addPatient(patient);
    return reply.code(201).send(patient);
  });

  app.get("/alerts", { preHandler: requireRole("dispatcher", "nurse", "doctor") }, async () =>
    deps.repo.listAlerts(),
  );

  // Caregiver-facing: only the alerts for patients this caregiver is linked to.
  app.get("/caregiver/alerts", { preHandler: requireRole("family_caregiver") }, async (req) => {
    const me = userOf(req).userId;
    const mine = new Set(deps.repo.listPatients().filter((p) => p.caregiverIds.includes(me)).map((p) => p.id));
    return deps.repo.listAlerts().filter((a) => mine.has(a.patientId));
  });

  // Simulated device: a recognised HELP gesture fires an alert.
  app.post("/patients/:id/help", { preHandler: requireRole("patient", "dispatcher") }, async (req) => {
    const { id } = req.params as { id: string };
    return deps.service.onHelpDetected(id);
  });

  // Run a simulated sensor scenario through the real detector with the patient's
  // VNPT AI pattern. Fires an alert only when the detector recognises HELP, so
  // chewing/talking do nothing and a deliberate gesture calls for help.
  app.post("/patients/:id/simulate", { preHandler: requireRole("patient", "dispatcher") }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { scenario } = (req.body ?? {}) as { scenario?: ScenarioName | "help" };
    const patient = deps.repo.getPatient(id);
    if (!patient) return reply.code(404).send({ error: "unknown patient" });
    const helpPattern = getPreset(patient.helpPatternId);
    // "help" = a deliberate gesture of this patient's own pattern (always fires);
    // a named scenario shows what ordinary activity does (chewing/talking do not).
    const samples = !scenario || scenario === "help" ? generateDeliberate(helpPattern) : generateScenario(scenario);
    if (samples.length === 0) {
      deps.service.onDeviceHealth(id, { connected: false, batteryPct: null, lastSampleT: null });
      return { helpDetected: false, disconnected: true };
    }
    const cfg = deriveConfig(patient.calibration);
    const res = detect(samples, cfg, helpPattern, getPreset(patient.cancelPatternId));
    if (res.help.matched) {
      const alert = deps.service.onHelpDetected(id);
      return { helpDetected: true, alertId: alert.id };
    }
    return { helpDetected: false };
  });

  // The sensor trace the dashboard shows when a dispatcher opens a patient: the
  // patient's own HELP gesture run through the real detector, so the board can
  // show what VNPT AI watches for and which bites formed the match. Simulated —
  // v1 stores no raw capture per alert (the BLE sensor lands later).
  app.get("/patients/:id/signal", { preHandler: requireRole("dispatcher", "nurse", "doctor", "patient", "family_caregiver") }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const patient = deps.repo.getPatient(id);
    if (!patient) return reply.code(404).send({ error: "unknown patient" });
    const help = getPreset(patient.helpPatternId);
    // On the dashboard monitor a calm patient reads as a flat idle baseline with
    // no spikes; the bite pattern only shows while they are calling. The patient
    // and caregiver apps always get the gesture, since they illustrate the
    // patient's own pattern.
    const role = userOf(req).role;
    const teaching = role === "patient" || role === "family_caregiver";
    const calling = !!deps.repo.getOpenAlertForPatient(id);
    const samples = teaching || calling ? generateDeliberate(help) : generateScenario("idle", { durationMs: 6000 });
    const cfg = deriveConfig(patient.calibration);
    const res = detect(samples, cfg, help, getPreset(patient.cancelPatternId));
    return {
      patientId: id,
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

  app.post("/patients/:id/cancel", { preHandler: requireRole("patient", "dispatcher") }, async (req) => {
    const { id } = req.params as { id: string };
    return deps.service.onCancelGesture(id) ?? { cancelled: false };
  });

  app.post("/patients/:id/health", { preHandler: requireRole("patient", "dispatcher") }, async (req) => {
    const { id } = req.params as { id: string };
    deps.service.onDeviceHealth(id, req.body as SensorHealth);
    return { ok: true };
  });

  app.post("/alerts/:id/ack", { preHandler: requireRole("family_caregiver", "nurse", "doctor", "dispatcher") }, async (req) => {
    const { id } = req.params as { id: string };
    return deps.service.acknowledge(id, userOf(req).userId);
  });

  app.post("/alerts/:id/dispatch", { preHandler: requireRole("dispatcher", "nurse", "doctor") }, async (req) => {
    const { id } = req.params as { id: string };
    return deps.service.dispatch(id, userOf(req).userId);
  });

  app.post("/alerts/:id/resolve", { preHandler: requireRole("dispatcher", "nurse", "doctor") }, async (req) => {
    const { id } = req.params as { id: string };
    const { outcome } = (req.body ?? {}) as { outcome?: AlertOutcome };
    return deps.service.resolve(id, outcome ?? "test", userOf(req).userId);
  });

  return app;
}
