import { test } from "node:test";
import assert from "node:assert/strict";
import { AlertService } from "./domain/alert-service.ts";
import { InMemoryRepository, ManualClock, RecordingHub, RecordingNotifier, realClock } from "./adapters/memory.ts";
import { buildApp } from "./server.ts";
import { PushNotifier } from "./adapters/push.ts";
import { socketStaffAllowed, signToken } from "./auth.ts";
import { seed } from "./seed.ts";

const SECRET = "test-secret";

async function app() {
  const repo = new InMemoryRepository();
  seed(repo);
  const notifier = new RecordingNotifier();
  const hub = new RecordingHub();
  const clock = new ManualClock(1_000);
  const service = new AlertService({ repo, notifier, hub, clock, scheduler: clock });
  const instance = await buildApp({ service, repo, secret: SECRET });
  return { instance, repo, notifier, hub };
}

async function token(instance: Awaited<ReturnType<typeof app>>["instance"], username: string) {
  const res = await instance.inject({ method: "POST", url: "/auth/login", payload: { username, password: "pw" } });
  return JSON.parse(res.body).token as string;
}

test("login rejects bad credentials and issues a token for a known user", async () => {
  const { instance } = await app();
  const bad = await instance.inject({ method: "POST", url: "/auth/login", payload: { username: "nurse1", password: "no" } });
  assert.equal(bad.statusCode, 401);
  const ok = await instance.inject({ method: "POST", url: "/auth/login", payload: { username: "nurse1", password: "pw" } });
  assert.equal(ok.statusCode, 200);
  assert.ok(JSON.parse(ok.body).token);
  await instance.close();
});

test("the alert queue is protected and the patient list seeds the demo patients", async () => {
  const { instance } = await app();
  const anon = await instance.inject({ method: "GET", url: "/alerts" });
  assert.equal(anon.statusCode, 401);

  const t = await token(instance, "disp1");
  const patients = await instance.inject({ method: "GET", url: "/patients", headers: { authorization: `Bearer ${t}` } });
  assert.equal(patients.statusCode, 200);
  assert.equal(JSON.parse(patients.body).length, 8);
  await instance.close();
});

test("end to end over HTTP: HELP fires an alert, dashboard sees it, dispatcher resolves it", async () => {
  const { instance, hub } = await app();
  const patT = await token(instance, "pat1");
  const dispT = await token(instance, "disp1");

  const help = await instance.inject({
    method: "POST",
    url: "/patients/p-ward-204/help",
    headers: { authorization: `Bearer ${patT}` },
  });
  assert.equal(help.statusCode, 200);
  const alert = JSON.parse(help.body);
  assert.equal(alert.patientId, "p-ward-204");

  // the dashboard hub received a broadcast
  assert.ok(hub.events.some((e) => e.type === "alert_created"));

  const queue = await instance.inject({ method: "GET", url: "/alerts", headers: { authorization: `Bearer ${dispT}` } });
  assert.equal(JSON.parse(queue.body).length, 1);

  const resolved = await instance.inject({
    method: "POST",
    url: `/alerts/${alert.id}/resolve`,
    headers: { authorization: `Bearer ${dispT}` },
    payload: { outcome: "real_emergency" },
  });
  assert.equal(JSON.parse(resolved.body).status, "resolved");
  await instance.close();
});

test("/simulate runs the real detector: a double bite calls for help, chewing does not", async () => {
  const { instance } = await app();
  const patT = await token(instance, "pat1");
  const hdr = { authorization: `Bearer ${patT}` };

  const chew = await instance.inject({ method: "POST", url: "/patients/p-ward-204/simulate", headers: hdr, payload: { scenario: "chewing" } });
  assert.equal(JSON.parse(chew.body).helpDetected, false);

  const bite = await instance.inject({ method: "POST", url: "/patients/p-ward-204/simulate", headers: hdr, payload: { scenario: "double_bite" } });
  const body = JSON.parse(bite.body);
  assert.equal(body.helpDetected, true);
  assert.ok(body.alertId);

  // "help" fires the patient's own pattern, even the bruxism patient's bite-pause-bite.
  // A dispatcher may simulate any patient; pat1 could only reach p-ward-204.
  const dispT = await token(instance, "disp1");
  const brux = await instance.inject({ method: "POST", url: "/patients/p-home-brux/simulate", headers: { authorization: `Bearer ${dispT}` }, payload: { scenario: "help" } });
  assert.equal(JSON.parse(brux.body).helpDetected, true);
  await instance.close();
});

test("/signal: a calm patient is a flat idle baseline; a calling patient shows the HELP spikes", async () => {
  const { instance } = await app();
  const dispT = await token(instance, "disp1");
  const patT = await token(instance, "pat1");

  // Calm (no open alert): flat baseline, no spikes, no match.
  const calm = JSON.parse((await instance.inject({ method: "GET", url: "/patients/p-ward-208/signal", headers: { authorization: `Bearer ${dispT}` } })).body);
  assert.ok(calm.samples.length > 0);
  assert.equal(calm.events.length, 0);
  assert.equal(calm.help.matched, false);
  assert.ok(calm.amplitudeThreshold > 0);

  // Calling (open alert): the bite pattern with a match.
  await instance.inject({ method: "POST", url: "/patients/p-ward-204/help", headers: { authorization: `Bearer ${patT}` } });
  const calling = JSON.parse((await instance.inject({ method: "GET", url: "/patients/p-ward-204/signal", headers: { authorization: `Bearer ${dispT}` } })).body);
  assert.ok(calling.events.length >= 2);
  assert.equal(calling.help.matched, true);

  // view=pattern always teaches the patient's own gesture. pat1 reaches only p-ward-204.
  const teach = JSON.parse((await instance.inject({ method: "GET", url: "/patients/p-ward-204/signal?view=pattern", headers: { authorization: `Bearer ${patT}` } })).body);
  assert.ok(teach.events.length >= 2);
  await instance.close();
});

test("POST /patients adds a patient; VNPT AI assigns the pattern", async () => {
  const { instance } = await app();
  const dispT = await token(instance, "disp1");
  const created = await instance.inject({
    method: "POST",
    url: "/patients",
    headers: { authorization: `Bearer ${dispT}` },
    payload: { displayName: "Ngô Thị K", careCategory: "rehab", dependencyLevel: "high", involuntaryJawActivity: true, location: { ward: "4", room: "402" } },
  });
  assert.equal(created.statusCode, 201);
  const p = JSON.parse(created.body);
  assert.equal(p.careCategory, "rehab");
  assert.equal(p.helpPatternId, "bite_pause_bite"); // involuntary jaw => bite-pause-bite

  const list = JSON.parse((await instance.inject({ method: "GET", url: "/patients", headers: { authorization: `Bearer ${dispT}` } })).body);
  assert.equal(list.length, 9);

  // a family caregiver cannot add patients
  const careT = await token(instance, "care1");
  const denied = await instance.inject({ method: "POST", url: "/patients", headers: { authorization: `Bearer ${careT}` }, payload: { displayName: "x" } });
  assert.equal(denied.statusCode, 403);
  await instance.close();
});

test("a caregiver sees only their patients' alerts", async () => {
  const { instance } = await app();
  const patT = await token(instance, "pat1");
  const careT = await token(instance, "care1");
  await instance.inject({ method: "POST", url: "/patients/p-ward-204/help", headers: { authorization: `Bearer ${patT}` } });

  const mine = await instance.inject({ method: "GET", url: "/caregiver/alerts", headers: { authorization: `Bearer ${careT}` } });
  assert.equal(mine.statusCode, 200);
  assert.equal(JSON.parse(mine.body).length, 1);
  await instance.close();
});

test("a family caregiver cannot resolve from the dashboard (role gate)", async () => {
  const { instance } = await app();
  const patT = await token(instance, "pat1");
  const careT = await token(instance, "care1");
  const help = await instance.inject({
    method: "POST",
    url: "/patients/p-ward-204/help",
    headers: { authorization: `Bearer ${patT}` },
  });
  const alert = JSON.parse(help.body);
  const res = await instance.inject({
    method: "POST",
    url: `/alerts/${alert.id}/resolve`,
    headers: { authorization: `Bearer ${careT}` },
    payload: { outcome: "test" },
  });
  assert.equal(res.statusCode, 403);
  await instance.close();
});

test("unknown ids answer 404 and a bad outcome answers 400, never 500", async () => {
  const { instance } = await app();
  const dispT = await token(instance, "disp1");
  const patT = await token(instance, "pat1");
  const auth = (t: string) => ({ authorization: `Bearer ${t}` });
  assert.equal((await instance.inject({ method: "POST", url: "/alerts/nope/ack", headers: auth(dispT) })).statusCode, 404);
  assert.equal((await instance.inject({ method: "POST", url: "/patients/nope/help", headers: auth(dispT) })).statusCode, 404);
  const help = JSON.parse((await instance.inject({ method: "POST", url: "/patients/p-ward-204/help", headers: auth(patT) })).body);
  const bad = await instance.inject({ method: "POST", url: `/alerts/${help.id}/resolve`, headers: auth(dispT), payload: { outcome: "bogus" } });
  assert.equal(bad.statusCode, 400);
  await instance.close();
});

test("/need attaches the patient's need to their open call", async () => {
  const { instance } = await app();
  const patT = await token(instance, "pat1");
  const auth = { authorization: `Bearer ${patT}` };
  const none = await instance.inject({ method: "POST", url: "/patients/p-ward-204/need", headers: auth, payload: { need: "pain" } });
  assert.equal(none.statusCode, 409, "no open call yet");
  await instance.inject({ method: "POST", url: "/patients/p-ward-204/help", headers: auth });
  const bad = await instance.inject({ method: "POST", url: "/patients/p-ward-204/need", headers: auth, payload: { need: "pizza" } });
  assert.equal(bad.statusCode, 400);
  const other = await instance.inject({ method: "POST", url: "/patients/p-home-brux/need", headers: auth, payload: { need: "breath" } });
  assert.equal(other.statusCode, 403, "never another patient");
  const ok = await instance.inject({ method: "POST", url: "/patients/p-ward-204/need", headers: auth, payload: { need: "breath" } });
  assert.equal(JSON.parse(ok.body).need, "breath");
  const send = (payload: object) => instance.inject({ method: "POST", url: "/patients/p-ward-204/need", headers: auth, payload });
  assert.equal(JSON.parse((await send({ need: "pain", detail: "belly" })).body).needDetail, "belly");
  assert.equal((await send({ need: "pain", detail: "hot" })).statusCode, 400, "a detail must belong to its need");
  assert.equal(JSON.parse((await send({ need: "thirst" })).body).needDetail, undefined, "a new need drops the old detail");
  await instance.close();
});

test("/patients/:id/alert shows the caller the progress of their latest call", async () => {
  const { instance } = await app();
  const patT = await token(instance, "pat1");
  const nurseT = await token(instance, "nurse1");
  const pat = { authorization: `Bearer ${patT}` };
  const none = await instance.inject({ method: "GET", url: "/patients/p-ward-204/alert", headers: pat });
  assert.equal(none.body, "null");
  const help = JSON.parse((await instance.inject({ method: "POST", url: "/patients/p-ward-204/help", headers: pat })).body);
  await instance.inject({ method: "POST", url: `/alerts/${help.id}/ack`, headers: { authorization: `Bearer ${nurseT}` } });
  const now = JSON.parse((await instance.inject({ method: "GET", url: "/patients/p-ward-204/alert", headers: pat })).body);
  assert.equal(now.id, help.id);
  assert.equal(now.status, "acknowledged");
  assert.equal((await instance.inject({ method: "GET", url: "/patients/p-home-brux/alert", headers: pat })).statusCode, 403, "never another patient's call");
  await instance.close();
});

test("/chat answers signed-in users and rejects empty or long questions", async () => {
  const { instance } = await app();
  const careT = await token(instance, "care1");
  const auth = { authorization: `Bearer ${careT}` };
  assert.equal((await instance.inject({ method: "POST", url: "/chat", payload: { message: "hi" } })).statusCode, 401);
  const ok = await instance.inject({ method: "POST", url: "/chat", headers: auth, payload: { message: "Báo giả là gì?" } });
  assert.equal(JSON.parse(ok.body).source, "faq");
  assert.equal((await instance.inject({ method: "POST", url: "/chat", headers: auth, payload: { message: " " } })).statusCode, 400);
  assert.equal((await instance.inject({ method: "POST", url: "/chat", headers: auth, payload: { message: "x".repeat(501) } })).statusCode, 400);
  await instance.close();
});

test("register creates a caregiver; a duplicate phone and a short password are refused", async () => {
  const { instance } = await app();
  const ok = await instance.inject({ method: "POST", url: "/auth/register", payload: { displayName: "Lan", phone: "0901234567", password: "longpass1" } });
  assert.equal(ok.statusCode, 201);
  assert.ok(JSON.parse(ok.body).token);
  // the same number written as +84 is the same account
  const dup = await instance.inject({ method: "POST", url: "/auth/register", payload: { displayName: "Lan2", phone: "+84901234567", password: "longpass1" } });
  assert.equal(dup.statusCode, 409);
  const short = await instance.inject({ method: "POST", url: "/auth/register", payload: { displayName: "x", phone: "0912345678", password: "short" } });
  assert.equal(short.statusCode, 400);
  assert.equal(JSON.parse(short.body).field, "password");
  await instance.close();
});

test("a registered caregiver logs in by phone; the wrong password is refused", async () => {
  const { instance } = await app();
  await instance.inject({ method: "POST", url: "/auth/register", payload: { displayName: "Lan", phone: "0901234567", password: "longpass1" } });
  const ok = await instance.inject({ method: "POST", url: "/auth/login", payload: { phone: "+84901234567", password: "longpass1" } });
  assert.equal(ok.statusCode, 200);
  const bad = await instance.inject({ method: "POST", url: "/auth/login", payload: { phone: "0901234567", password: "wrong" } });
  assert.equal(bad.statusCode, 401);
  await instance.close();
});

test("a pairing code works once, then is used up or replaced", async () => {
  const { instance } = await app();
  const careT = await token(instance, "care1"); // linked to p-ward-204
  const mk = async () =>
    JSON.parse((await instance.inject({ method: "POST", url: "/caregiver/patients/p-ward-204/pair-code", headers: { authorization: `Bearer ${careT}` } })).body).code as string;

  const code = await mk();
  const paired = await instance.inject({ method: "POST", url: "/auth/pair", payload: { code } });
  assert.equal(paired.statusCode, 200);
  const body = JSON.parse(paired.body);
  assert.equal(body.user.role, "patient");
  assert.equal(body.patient.id, "p-ward-204");
  // used once
  assert.equal((await instance.inject({ method: "POST", url: "/auth/pair", payload: { code } })).statusCode, 401);
  // a new code replaces the old one
  const c1 = await mk();
  const c2 = await mk();
  assert.equal((await instance.inject({ method: "POST", url: "/auth/pair", payload: { code: c1 } })).statusCode, 401);
  assert.equal((await instance.inject({ method: "POST", url: "/auth/pair", payload: { code: c2 } })).statusCode, 200);
  await instance.close();
});

test("pair codes expire and are one-time at the store level", () => {
  const repo = new InMemoryRepository();
  repo.savePairCode("p-x", "123456", 1_000);
  assert.equal(repo.redeemPairCode("123456", 2_000), undefined); // past expiry
  repo.savePairCode("p-y", "654321", 5_000);
  assert.equal(repo.redeemPairCode("654321", 4_000), "p-y"); // valid
  assert.equal(repo.redeemPairCode("654321", 4_000), undefined); // already used
});

test("a patient is blocked from another patient on help, simulate, signal, cancel, health", async () => {
  const { instance } = await app();
  const hdr = { authorization: `Bearer ${await token(instance, "pat1")}` }; // linked to p-ward-204 only
  const other = "p-home-brux";
  const results = await Promise.all([
    instance.inject({ method: "POST", url: `/patients/${other}/help`, headers: hdr }),
    instance.inject({ method: "POST", url: `/patients/${other}/simulate`, headers: hdr, payload: { scenario: "help" } }),
    instance.inject({ method: "GET", url: `/patients/${other}/signal`, headers: hdr }),
    instance.inject({ method: "POST", url: `/patients/${other}/cancel`, headers: hdr }),
    instance.inject({ method: "POST", url: `/patients/${other}/health`, headers: hdr, payload: { connected: true, batteryPct: 90, lastSampleT: 1 } }),
  ]);
  for (const r of results) assert.equal(r.statusCode, 403);
  await instance.close();
});

test("a caregiver cannot reach an unlinked patient or its alert", async () => {
  const { instance } = await app();
  const reg = JSON.parse((await instance.inject({ method: "POST", url: "/auth/register", payload: { displayName: "Minh", phone: "0988888888", password: "longpass1" } })).body);
  const hdr = { authorization: `Bearer ${reg.token}` }; // a caregiver linked to nobody
  assert.equal((await instance.inject({ method: "POST", url: "/caregiver/patients/p-ward-204/pair-code", headers: hdr })).statusCode, 403);

  const patT = await token(instance, "pat1");
  const alert = JSON.parse((await instance.inject({ method: "POST", url: "/patients/p-ward-204/help", headers: { authorization: `Bearer ${patT}` } })).body);
  assert.equal((await instance.inject({ method: "POST", url: `/alerts/${alert.id}/ack`, headers: hdr })).statusCode, 403);
  assert.equal(JSON.parse((await instance.inject({ method: "GET", url: "/caregiver/alerts", headers: hdr })).body).length, 0);
  await instance.close();
});

test("the live socket is refused without a staff token", () => {
  assert.equal(socketStaffAllowed(undefined, SECRET), false);
  assert.equal(socketStaffAllowed(signToken({ userId: "u-care1", role: "family_caregiver" }, SECRET, "1h"), SECRET), false);
  assert.equal(socketStaffAllowed(signToken({ userId: "u-disp1", role: "dispatcher" }, SECRET, "1h"), SECRET), true);
});

test("only someone who can reach the call can say they arrived; the patient sees who", async () => {
  const { instance } = await app();
  const as = async (u: string) => ({ authorization: `Bearer ${await token(instance, u)}` });
  const [pat, care] = [await as("pat1"), await as("care1")];
  const alert = JSON.parse((await instance.inject({ method: "POST", url: "/patients/p-ward-204/help", headers: pat })).body);
  const arrive = (headers: Record<string, string>, id = alert.id) => instance.inject({ method: "POST", url: `/alerts/${id}/arrive`, headers });
  const reg = JSON.parse((await instance.inject({ method: "POST", url: "/auth/register", payload: { displayName: "Minh", phone: "0977777777", password: "longpass1" } })).body);
  assert.equal((await arrive({ authorization: `Bearer ${reg.token}` })).statusCode, 403);
  assert.equal((await arrive(pat)).statusCode, 403);
  assert.equal((await arrive(care, "nope")).statusCode, 404);
  assert.equal((await arrive(care)).statusCode, 200);
  const mine = JSON.parse((await instance.inject({ method: "GET", url: "/me/alert", headers: pat })).body);
  assert.equal(mine.arrivedBy.role, "family_caregiver");
  assert.equal(mine.alert.status, "acknowledged");
  await instance.close();
});

test("push: only a caregiver registers a phone, and only at a real push service", async () => {
  const repo = new InMemoryRepository();
  seed(repo);
  const push = new PushNotifier({ repo, next: { notify() {} }, post: (async () => new Response(null, { status: 201 })) as unknown as typeof fetch });
  const service = new AlertService({ repo, notifier: push, hub: { broadcast() {} }, clock: realClock, scheduler: { after: () => () => {} } });
  const instance = await buildApp({ service, repo, secret: "s", push });
  const as = async (u: string) => ({ authorization: `Bearer ${await token(instance, u)}` });
  const [pat, care] = [await as("pat1"), await as("care1")];
  const post = (url: string, headers: Record<string, string>, payload?: object) => instance.inject({ method: "POST", url, headers, ...(payload && { payload }) });
  const endpoint = "https://fcm.googleapis.com/fcm/send/x";
  assert.equal((await post("/me/push", pat, { endpoint })).statusCode, 403);
  assert.equal((await post("/me/push", care, { endpoint: "http://10.0.0.1/" })).statusCode, 400);
  assert.equal((await post("/me/push", care, { endpoint })).statusCode, 200);
  assert.equal(JSON.parse((await instance.inject({ method: "GET", url: "/push/key", headers: care })).body).key, push.publicKey);
  assert.equal(JSON.parse((await post("/me/push/test", care)).body).sent, 1);
  assert.equal((await post("/me/push/test", care)).statusCode, 429);
  await post("/me/push/remove", care, { endpoint });
  assert.equal(push.of("u-care1").length, 0);
  await instance.close();
});
