import { test } from "node:test";
import assert from "node:assert/strict";
import { isDangerNeed as shared, NEED_DETAILS, NEED_IDS } from "../../../packages/types/src/index.ts";
import type { Alert } from "@peep/types";
import type { PatientWithHealth } from "./api";
import { strings } from "./i18n.ts";
import { byPriority, card115, isDangerNeed, needsPerson, sensorCheck } from "./urgency.ts";
import { statusText, waitingNews } from "./voiceAnswers.ts";

const t = strings.vi;
const NOW = new Date(2026, 11, 23, 9, 0, 0).getTime();
const call = (id: string, o: Partial<Alert> = {}): Alert => ({ id, patientId: id, status: "delivered", repeatCount: 0, createdAt: NOW - 60_000, provisionalUntil: 0, notified: [], ...o });
const home = { id: "b", displayName: "Trần Văn B", locationType: "home", location: { address: "12 Lê Lợi, Quận 3" }, conditions: ["stroke", "khác"], emergencyContacts: [{ name: "Vợ", phone: "091xxxxxxx" }], sensorHealth: null } as unknown as PatientWithHealth;

test("the phone and the server agree on which needs are dangerous", () => {
  for (const need of NEED_IDS) for (const needDetail of [undefined, ...(NEED_DETAILS[need] ?? [])]) assert.equal(isDangerNeed({ need, needDetail }), shared({ need, needDetail }), `${need} ${needDetail}`);
});

test("queue: dangerous first, then calls nobody has, then the longest wait; someone at the bedside last", () => {
  const list = [
    call("here", { need: "breath", status: "acknowledged", arrivedAt: NOW }),
    call("taken", { status: "acknowledged", createdAt: NOW - 900_000 }),
    call("thirst", { need: "thirst", createdAt: NOW - 500_000 }),
    call("late", { status: "acknowledged", realertAt: NOW, createdAt: NOW - 600_000 }),
    call("chest", { need: "pain", needDetail: "chest", createdAt: NOW }),
    call("breath", { need: "breath", status: "acknowledged" }),
  ];
  assert.deepEqual(list.sort(byPriority).map((a) => a.id), ["chest", "breath", "late", "thirst", "taken", "here"]);
});

test("a call answered but re-alerted needs a person; one with somebody there does not", () => {
  assert.equal(needsPerson(call("x", { status: "acknowledged", realertAt: NOW })), true);
  assert.equal(needsPerson(call("x", { status: "acknowledged", arrivedAt: NOW })), false);
  assert.equal(needsPerson(call("x", { status: "resolved", realertAt: NOW })), false);
});

test("115 card: address first, unknown stays unknown, and every row is in the text", () => {
  const c = card115(call("b", { need: "breath" }), home, null, null, NOW, t);
  assert.equal(c.rows[0]!.value, "12 Lê Lợi, Quận 3");
  assert.equal(c.rows.filter((r) => r.value === t.c115_unknown).length, 2);
  assert.match(c.text, /^Tôi cần xe cấp cứu\. Địa chỉ: 12 Lê Lợi, Quận 3\./);
  assert.match(c.text, /Đột quỵ, khác/);
  assert.ok(!c.text.includes("{") && !c.text.includes(".."), c.text);
  assert.match(card115(call("b"), home, "no", "no", NOW, t).text, /KHÔNG tỉnh.*KHÔNG thở/);
});

test("115 card: a missing address or patient is said, not hidden", () => {
  assert.equal(card115(call("b"), { ...home, location: {} } as PatientWithHealth, null, null, NOW, t).rows[0]!.value, t.c115_noAddress);
  assert.equal(card115(call("b"), undefined, null, null, NOW, t).rows[0]!.value, t.c115_noAddress);
  const ward = card115(call("b"), { ...home, locationType: "ward", location: { room: "204", ward: "3" } } as PatientWithHealth, null, null, NOW, t);
  assert.equal(ward.ward, true);
  assert.match(ward.rows[0]!.value, /phòng 204, khoa 3/);
});

test("shift check: a lost sensor beats a low battery beats a simulated one", () => {
  const p = (displayName: string, sensorHealth: unknown) => ({ ...home, displayName, sensorHealth }) as PatientWithHealth;
  const ok = p("A", { connected: true, batteryPct: 80 });
  const low = p("B", { connected: true, batteryPct: 9 });
  const lost = p("C", { connected: false, batteryPct: null });
  assert.equal(sensorCheck([ok], t).level, "ok");
  assert.match(sensorCheck([ok, low], t).text, /B/);
  assert.equal(sensorCheck([ok, low, lost], t).level, "bad");
  assert.equal(sensorCheck([ok, p("D", null)], t).level, "warn");
});

test("the patient is told about a re-alert and an arrival, once each", () => {
  const by = { name: "care1", role: "family_caregiver" as const, at: NOW - 5_000 };
  const again = { alert: call("x", { status: "acknowledged", realertAt: NOW }), answeredBy: by };
  assert.match(statusText(again, NOW, t), /Chưa có ai báo đã tới/);
  assert.equal(waitingNews(again, NOW, t)!.key, waitingNews(again, NOW + 60_000, t)!.key);
  const here = { alert: call("x", { status: "acknowledged", arrivedAt: NOW }), answeredBy: by, arrivedBy: by };
  assert.match(waitingNews(here, NOW, t)!.text, /care1 báo đã tới.*GỌI LẠI/);
  assert.match(statusText(here, NOW, t), /care1 báo đã tới/);
});
