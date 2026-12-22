import { test } from "node:test";
import assert from "node:assert/strict";
import { AlertService } from "./domain/alert-service.ts";
import { InMemoryRepository, ManualClock, RecordingHub, RecordingNotifier } from "./adapters/memory.ts";
import { buildApp } from "./server.ts";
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

test("the alert queue is protected and the patient list seeds three demo patients", async () => {
  const { instance } = await app();
  const anon = await instance.inject({ method: "GET", url: "/alerts" });
  assert.equal(anon.statusCode, 401);

  const t = await token(instance, "disp1");
  const patients = await instance.inject({ method: "GET", url: "/patients", headers: { authorization: `Bearer ${t}` } });
  assert.equal(patients.statusCode, 200);
  assert.equal(JSON.parse(patients.body).length, 3);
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

  // "help" fires the patient's own pattern, even the bruxism patient's bite-pause-bite
  const brux = await instance.inject({ method: "POST", url: "/patients/p-home-brux/simulate", headers: hdr, payload: { scenario: "help" } });
  assert.equal(JSON.parse(brux.body).helpDetected, true);
  await instance.close();
});

test("/signal returns the patient's HELP trace with detected events and a match", async () => {
  const { instance } = await app();
  const dispT = await token(instance, "disp1");
  const res = await instance.inject({
    method: "GET",
    url: "/patients/p-ward-204/signal",
    headers: { authorization: `Bearer ${dispT}` },
  });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.ok(body.samples.length > 0);
  assert.ok(body.events.length >= 2); // double bite => at least two events
  assert.equal(body.help.matched, true);
  assert.ok(body.amplitudeThreshold > 0);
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
  assert.equal((await instance.inject({ method: "POST", url: "/patients/nope/help", headers: auth(patT) })).statusCode, 404);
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
  const ok = await instance.inject({ method: "POST", url: "/patients/p-ward-204/need", headers: auth, payload: { need: "breath" } });
  assert.equal(JSON.parse(ok.body).need, "breath");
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
  assert.equal((await instance.inject({ method: "GET", url: "/patients/nope/alert", headers: pat })).statusCode, 404);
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
