import type { AlertOutcome, PatientProfile, Role } from "@peep/types";
import { InMemoryRepository } from "./adapters/memory.ts";
import { AlertService, type AlertConfig } from "./domain/alert-service.ts";
import { PAIR_CODE_TTL_MS, createPatient, patientSignal, type NewPatientBody } from "./domain/patients.ts";
import type { AlertEvent, Clock, Scheduler } from "./domain/ports.ts";
import { seed } from "./seed.ts";
import { MOCK_USERS, normalizePhone, type AuthUser } from "./users.ts";

// The backend without a server: the same store, alert rules and routes, for one
// visitor, inside their own browser. The presentation at /play runs on it, so
// any number of people can watch at once and nobody waits for a server.
// No Node imports. sandbox.test.ts checks its answers against server.ts.

export interface SandboxReply {
  status: number;
  body: unknown;
}

export interface Sandbox {
  request(method: string, path: string, token?: string, body?: unknown): SandboxReply;
  /** The live alert feed the dashboard gets over a socket. */
  onAlert(fn: (event: AlertEvent) => void): () => void;
}

const STAFF: Role[] = ["dispatcher", "nurse", "doctor"];

export function createSandbox(deps: { clock: Clock; scheduler: Scheduler; config?: AlertConfig }): Sandbox {
  const { clock } = deps;
  const repo = new InMemoryRepository();
  seed(repo);
  const listeners = new Set<(event: AlertEvent) => void>();
  const service = new AlertService({
    repo,
    clock,
    scheduler: deps.scheduler,
    config: deps.config,
    notifier: { notify: () => {} },
    hub: { broadcast: (event) => listeners.forEach((fn) => fn(event)) },
  });

  const sessions = new Map<string, AuthUser>();
  const passwords = new Map<string, string>(); // kept in this tab only, for its own made-up accounts
  const session = (user: AuthUser) => {
    const token = crypto.randomUUID();
    sessions.set(token, user);
    return { token, user };
  };
  const mockOf = (userId: string) => Object.entries(MOCK_USERS).find(([, v]) => v.user.userId === userId);
  const nameOf = (userId: string) => repo.getAccountById(userId)?.displayName ?? mockOf(userId)?.[0];
  const roleOf = (userId: string) => repo.getAccountById(userId)?.role ?? mockOf(userId)?.[1].user.role;
  const withHealth = (p: PatientProfile) => ({ ...p, sensorHealth: repo.getSensorHealth(p.id) ?? null });

  const ok = (body: unknown, status = 200): SandboxReply => ({ status, body });
  const fail = (status: number, error: string, field?: string): SandboxReply => ({ status, body: field ? { error, field } : { error } });

  function publicRoute(route: string, b: Record<string, string | undefined>): SandboxReply | null {
    if (route === "GET /health") return ok({ ok: true });
    if (route === "POST /auth/login") {
      const id = (b.username ?? b.phone ?? "").trim();
      const mock = MOCK_USERS[id];
      if (mock && mock.password === b.password) return ok(session(mock.user));
      const account = repo.getAccountByPhone(normalizePhone(id));
      if (account && passwords.get(account.userId) === b.password) return ok(session({ userId: account.userId, role: account.role }));
      return fail(401, "invalid credentials");
    }
    if (route === "POST /auth/register") {
      const displayName = (b.displayName ?? "").trim();
      const phone = normalizePhone(b.phone ?? "");
      const password = b.password ?? "";
      if (!displayName) return fail(400, "Hãy nhập tên.", "displayName");
      if (phone.replace(/\D/g, "").length < 9) return fail(400, "Số điện thoại không hợp lệ.", "phone");
      if (password.length < 8) return fail(400, "Mật khẩu cần ít nhất 8 ký tự.", "password");
      if (repo.getAccountByPhone(phone)) return fail(409, "Số điện thoại đã được dùng.", "phone");
      const user: AuthUser = { userId: `u-care-${crypto.randomUUID().slice(0, 8)}`, role: "family_caregiver" };
      repo.addAccount({ ...user, displayName, phone });
      passwords.set(user.userId, password);
      return ok(session(user), 201);
    }
    if (route === "POST /auth/pair") {
      const patientId = repo.redeemPairCode((b.code ?? "").trim(), clock.now());
      const patient = patientId ? repo.getPatient(patientId) : undefined;
      if (!patient) return fail(401, "Mã không đúng hoặc đã hết hạn.");
      const user: AuthUser = { userId: `u-pat-${crypto.randomUUID().slice(0, 8)}`, role: "patient" };
      repo.linkPatientUser(user.userId, patient.id);
      return ok({ ...session(user), patient: withHealth(patient) });
    }
    return null;
  }

  /** The patient this user may touch: patients their own, caregivers their linked ones, staff any. */
  function reach(user: AuthUser, patientId: string): PatientProfile | undefined {
    const patient = repo.getPatient(patientId);
    if (user.role === "patient") return repo.patientIdForUser(user.userId) === patientId ? patient : undefined;
    if (user.role === "family_caregiver") return patient?.caregiverIds.includes(user.userId) ? patient : undefined;
    return patient;
  }

  function request(method: string, path: string, token?: string, body?: unknown): SandboxReply {
    const url = new URL(path, "http://sandbox");
    const route = `${method} ${url.pathname}`;
    const open = publicRoute(route, (body ?? {}) as Record<string, string | undefined>);
    if (open) return open;

    const user = token ? sessions.get(token) : undefined;
    if (!user) return fail(401, "unauthorized");
    const staff = STAFF.includes(user.role);
    const caregiver = user.role === "family_caregiver";

    if (route === "GET /me") {
      const account = { userId: user.userId, role: user.role, displayName: nameOf(user.userId) ?? "" };
      if (caregiver) return ok({ account, patients: repo.caregiverPatients(user.userId).map(withHealth) });
      if (user.role !== "patient") return ok({ account });
      const own = repo.getPatient(repo.patientIdForUser(user.userId) ?? "");
      return ok({ account, patient: own ? withHealth(own) : null });
    }
    if (route === "GET /me/alert" && user.role === "patient") {
      const pid = repo.patientIdForUser(user.userId);
      if (!pid) return ok({ alert: null });
      const alert = repo.getOpenAlertForPatient(pid) ?? repo.mostRecentAlertForPatient(pid) ?? null;
      const by = alert?.acknowledgedByUserId;
      const answeredBy = by && alert.acknowledgedAt != null ? { name: nameOf(by), role: roleOf(by), at: alert.acknowledgedAt } : null;
      return ok({ alert: alert && { ...alert }, answeredBy });
    }
    if (route === "GET /patients" && staff) return ok(repo.listPatients().map(withHealth));
    if (route === "GET /alerts" && staff) return ok(repo.listAlerts());
    if (route === "GET /caregiver/alerts" && caregiver) {
      const mine = new Set(repo.caregiverPatients(user.userId).map((p) => p.id));
      return ok(repo.listAlerts().filter((a) => mine.has(a.patientId)));
    }
    if ((route === "POST /patients" && staff) || (route === "POST /caregiver/patients" && caregiver)) {
      const input = (body ?? {}) as NewPatientBody;
      if (!input.displayName?.trim()) return caregiver ? fail(400, "Hãy nhập tên bệnh nhân.", "displayName") : fail(400, "displayName required");
      return ok(createPatient(repo, input, [caregiver ? user.userId : "u-care1"]), 201);
    }

    const [, group, id = "", action = "", extra] = url.pathname.split("/");
    if (caregiver && method === "POST" && group === "caregiver" && action && extra === "pair-code") {
      if (!reach(user, action)) return fail(403, "forbidden");
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
      const expiresAt = clock.now() + PAIR_CODE_TTL_MS;
      repo.savePairCode(action, code, expiresAt);
      return ok({ code, expiresAt });
    }
    if (group === "patients" && action) {
      const patient = reach(user, id);
      if (!patient) return fail(403, "forbidden");
      if (method === "GET" && action === "signal") {
        const view = (url.searchParams.get("view") ?? undefined) as "live" | "pattern" | undefined;
        return ok(patientSignal(patient, !!repo.getOpenAlertForPatient(id), view));
      }
      if (method === "POST" && !caregiver) {
        if (action === "help") return ok({ ...service.onHelpDetected(id) });
        if (action === "cancel") return ok(service.onCancelGesture(id) ?? { cancelled: false });
      }
    }
    if (method === "POST" && group === "alerts" && action) {
      const alert = repo.getAlert(id);
      if (!alert || !reach(user, alert.patientId) || user.role === "patient") return fail(403, "forbidden");
      if (action === "ack") return ok(service.acknowledge(id, user.userId));
      if (action === "dispatch" && staff) return ok(service.dispatch(id, user.userId));
      if (action === "resolve" && staff) return ok(service.resolve(id, (body as { outcome?: AlertOutcome } | undefined)?.outcome ?? "test", user.userId));
    }
    return fail(403, "forbidden");
  }

  return {
    // Copied both ways, like a real network call: no page can change the store by hand.
    request: (method, path, token, body) => structuredClone(request(method, path, token, body)),
    onAlert(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
