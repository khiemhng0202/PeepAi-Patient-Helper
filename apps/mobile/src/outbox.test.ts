import { test } from "node:test";
import assert from "node:assert/strict";
import { KEEP_MS, merge, restore, willRetry } from "./outbox.ts";

test("a call kept on the phone survives a reload, but not half an hour", () => {
  assert.deepEqual(restore({ at: 1000, need: "breath" }, 5000), { at: 1000, need: "breath" });
  assert.equal(restore({ at: 1000 }, 1000 + KEEP_MS + 1), null);
  for (const bad of [null, "x", {}, { at: "1" }, { at: 9e15 }]) assert.equal(restore(bad, 5000), null);
});

test("pressing again keeps the first time; a new need replaces the old one", () => {
  const first = merge(null, 1000);
  assert.deepEqual(merge(first, 9000), { at: 1000 });
  assert.deepEqual(merge(merge(first, 9000, "pain", "chest"), 9500), { at: 1000, need: "pain", detail: "chest" });
  assert.deepEqual(merge({ at: 1000, need: "pain", detail: "chest" }, 9500, "breath"), { at: 1000, need: "breath" });
});

test("no answer and a broken server are tried again; a refusal is not", () => {
  for (const e of [new TypeError("Failed to fetch"), new Error("timeout"), { status: 500 }, { status: 503 }, { status: 429 }, null]) assert.equal(willRetry(e), true);
  for (const status of [400, 401, 403, 404]) assert.equal(willRetry({ status }), false);
});
