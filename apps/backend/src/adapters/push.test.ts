import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import type { AlertEvent, Notifier } from "../domain/ports.ts";
import { seed } from "../seed.ts";
import { InMemoryRepository } from "./memory.ts";
import { PushNotifier, isPushEndpoint, vapidKeys } from "./push.ts";

const FCM = "https://fcm.googleapis.com/fcm/send/abc";
const quiet: Notifier = { notify() {} };
function setup(status = 201) {
  const calls: { url: string; init: RequestInit }[] = [];
  const repo = new InMemoryRepository();
  seed(repo);
  const push = new PushNotifier({ repo, next: quiet, post: (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(null, { status }))) as unknown as typeof fetch });
  return { push, calls };
}
const event = (type: AlertEvent["type"]): AlertEvent => ({ type, at: 0, patientId: "p-ward-204" });
const settle = () => new Promise((r) => setTimeout(r, 20));

test("only the browsers' own push services are accepted", () => {
  for (const ok of [FCM, "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://sg2p.notify.windows.com/w/?token=x"]) assert.equal(isPushEndpoint(ok), true, ok);
  for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/", "https://fcm.googleapis.com.evil.com/x", "https://evil.com/fcm.googleapis.com", "https://fcm.googleapis.com:8080/x", "https://a@fcm.googleapis.com/x", "", null, 5]) assert.equal(isPushEndpoint(bad), false, String(bad));
});

test("a new call and a re-alert ring the caregiver, with no patient data in the message", async () => {
  const { push, calls } = setup();
  push.add("u-care1", FCM);
  push.notify("family_caregiver", "p-ward-204", event("alert_created"));
  push.notify("family_caregiver", "p-ward-204", event("alert_realerted"));
  push.notify("dispatcher", "p-ward-204", event("alert_created"));
  push.notify("family_caregiver", "p-ward-204", event("device_offline"));
  await settle();
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.init.body, undefined);
  assert.ok(!JSON.stringify(calls).includes("204"));
});

test("the signature is valid for the key the phone was given", async () => {
  const { push, calls } = setup();
  push.add("u-care1", FCM);
  assert.equal(await push.ring("u-care1"), 1);
  const [, jwt, k] = (calls[0]!.init.headers as Record<string, string>).authorization!.match(/^vapid t=(.+), k=(.+)$/)!;
  assert.equal(k, push.publicKey);
  const raw = Buffer.from(k!, "base64url");
  const pub = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") } });
  const [h, p, s] = jwt!.split(".");
  assert.ok(verify("sha256", Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(s!, "base64url")));
  const claims = JSON.parse(Buffer.from(p!, "base64url").toString());
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.ok(claims.exp * 1000 - Date.now() < 24 * 3600_000);
});

test("a fixed secret gives the same public key every time", () => {
  const secret = Buffer.alloc(32, 7).toString("base64url");
  assert.equal(vapidKeys(secret).publicKey, vapidKeys(secret).publicKey);
  assert.notEqual(vapidKeys().publicKey, vapidKeys().publicKey);
});

test("a phone that is gone is forgotten; a server error is not a reason to forget", async () => {
  const gone = setup(410);
  gone.push.add("u-care1", FCM);
  assert.equal(await gone.push.ring("u-care1"), 0);
  assert.equal(gone.push.of("u-care1").length, 0);
  const busy = setup(503);
  busy.push.add("u-care1", FCM);
  await busy.push.ring("u-care1");
  assert.equal(busy.push.of("u-care1").length, 1);
});

test("a phone follows the last person who signed in, five phones each, and nobody removes another's", () => {
  const { push } = setup();
  push.add("a", FCM);
  push.add("b", FCM);
  assert.equal(push.of("a").length, 0);
  push.remove("a", FCM);
  assert.equal(push.of("b").length, 1);
  for (let i = 0; i < 8; i++) push.add("a", `${FCM}${i}`);
  assert.deepEqual(push.of("a"), [3, 4, 5, 6, 7].map((i) => `${FCM}${i}`));
});
