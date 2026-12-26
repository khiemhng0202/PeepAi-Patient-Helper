import { test } from "node:test";
import assert from "node:assert/strict";
import { AlertService } from "./domain/alert-service.ts";
import { InMemoryRepository, ManualClock, RecordingHub, RecordingNotifier } from "./adapters/memory.ts";
import { createSandbox } from "./sandbox.ts";
import { buildApp } from "./server.ts";
import { seed } from "./seed.ts";

type Call = (method: "GET" | "POST", path: string, token?: string, body?: unknown) => Promise<{ status: number; body: any }>;

// Ids, tokens and pairing codes are random, so they are masked before comparing.
const mask = (v: unknown): string =>
  JSON.stringify(v, (key, value) => {
    if (key === "token" || key === "code") return "*";
    if (key === "expiresAt" || key === "recordedAt") return "*"; // wall clock, not the test clock
    return typeof value === "string" ? value.replace(/(u-care|u-pat|p)-[0-9a-f]{8}|[0-9a-f]{8}-[0-9a-f-]{27}/g, "$1*") : value;
  });

/** The presentation's story: sign up, add, pair, call, wait, accept, dispatch, close. */
async function story(call: Call, advance: (ms: number) => void) {
  const log: { step: string; status: number; body: string }[] = [];
  const run = async (step: string, ...args: Parameters<Call>) => {
    const r = await call(...args);
    log.push({ step, status: r.status, body: mask(r.body) });
    return r.body;
  };
  await run("bad login", "POST", "/auth/login", undefined, { username: "disp1", password: "no" });
  await run("no token", "GET", "/alerts");
  const staff = (await run("staff login", "POST", "/auth/login", undefined, { username: "disp1", password: "pw" })).token;
  await run("short password", "POST", "/auth/register", undefined, { displayName: "Linh", phone: "0900000002", password: "short" });
  const care = (await run("register", "POST", "/auth/register", undefined, { displayName: "Linh", phone: "0900 000 002", password: "long-enough" })).token;
  await run("phone taken", "POST", "/auth/register", undefined, { displayName: "Lan", phone: "+84900000002", password: "long-enough" });
  await run("caregiver login", "POST", "/auth/login", undefined, { username: "0900000002", password: "long-enough" });
  await run("caregiver cannot read the queue", "GET", "/alerts", care);
  await run("nameless patient", "POST", "/caregiver/patients", care, { displayName: " " });
  const patient = await run("add patient", "POST", "/caregiver/patients", care, { displayName: "Mrs. Hoa", conditions: ["stroke"], locationType: "home", location: { address: "District 7" } });
  await run("caregiver me", "GET", "/me", care);
  const { code } = await run("pair code", "POST", `/caregiver/patients/${patient.id}/pair-code`, care);
  const pat = (await run("pair", "POST", "/auth/pair", undefined, { code })).token;
  await run("code works once", "POST", "/auth/pair", undefined, { code });
  await run("patient me", "GET", "/me", pat);
  await run("someone else's patient", "POST", "/patients/p-ward-204/help", pat);
  await run("signal, calm", "GET", `/patients/${patient.id}/signal?view=live`, pat);

  await run("first call", "POST", `/patients/${patient.id}/help`, pat);
  advance(4_000);
  await run("cancel", "POST", `/patients/${patient.id}/cancel`, pat);
  const alert = await run("second call", "POST", `/patients/${patient.id}/help`, pat);
  await run("signal, calling", "GET", `/patients/${patient.id}/signal?view=live`, pat);
  await run("repeat", "POST", `/patients/${patient.id}/help`, pat);
  await run("caregiver list", "GET", "/caregiver/alerts", care);
  advance(60_000);
  await run("escalated", "GET", "/alerts", staff);
  await run("accept", "POST", `/alerts/${alert.id}/ack`, staff);
  await run("patient sees who", "GET", "/me/alert", pat);
  await run("dispatch", "POST", `/alerts/${alert.id}/dispatch`, staff);
  await run("caregiver cannot close", "POST", `/alerts/${alert.id}/resolve`, care, { outcome: "test" });
  await run("close", "POST", `/alerts/${alert.id}/resolve`, staff, { outcome: "real_emergency" });
  await run("queue at the end", "GET", "/alerts", staff);
  await run("patient at the end", "GET", "/me/alert", pat);
  await run("patients", "GET", "/patients", staff);
  return log;
}

test("the browser sandbox answers the whole story exactly as the server does", async () => {
  const serverClock = new ManualClock(1_000);
  const repo = new InMemoryRepository();
  seed(repo);
  const hub = new RecordingHub();
  const service = new AlertService({ repo, notifier: new RecordingNotifier(), hub, clock: serverClock, scheduler: serverClock });
  const app = await buildApp({ service, repo, secret: "test-secret" });
  const fromServer = await story(
    async (method, url, token, payload) => {
      const res = await app.inject({ method, url, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(payload ? { payload: payload as object } : {}) });
      return { status: res.statusCode, body: res.json() };
    },
    (ms) => serverClock.advance(ms),
  );
  await app.close();

  const boxClock = new ManualClock(1_000);
  const box = createSandbox({ clock: boxClock, scheduler: boxClock });
  const feed: string[] = [];
  box.onAlert((e) => feed.push(e.type));
  const fromBox = await story(async (...args) => box.request(...args), (ms) => boxClock.advance(ms));

  for (const [i, expected] of fromServer.entries()) assert.deepEqual(fromBox[i], expected, expected.step);
  assert.deepEqual(feed, hub.events.map((e) => e.type));
  assert.ok(feed.includes("alert_escalated"));
});
