import { test } from "node:test";
import assert from "node:assert/strict";
import type { DependencyLevel, PatientProfile } from "@peep/types";
import { defaultCalibration } from "@peep/core";
import { AlertService, DEFAULT_CONFIG } from "./alert-service.ts";
import {
  InMemoryRepository,
  ManualClock,
  RecordingHub,
  RecordingNotifier,
} from "../adapters/memory.ts";

function patient(id: string, dependencyLevel: DependencyLevel): PatientProfile {
  return {
    id,
    displayName: id,
    dependencyLevel,
    locationType: "ward",
    conditions: [],
    involuntaryJawActivity: false,
    jawControl: "normal",
    fatigue: "normal",
    hospitalId: "h1",
    caregiverIds: ["c1"],
    emergencyContacts: [],
    location: { ward: "3", room: "204" },
    helpPatternId: "double_bite",
    cancelPatternId: "long_clench",
    calibration: defaultCalibration(0),
  };
}

function setup() {
  const repo = new InMemoryRepository();
  const notifier = new RecordingNotifier();
  const hub = new RecordingHub();
  const clock = new ManualClock(1_000);
  const service = new AlertService({ repo, notifier, hub, clock, scheduler: clock });
  return { repo, notifier, hub, clock, service };
}

test("high-dependency patient alerts caregiver AND hospital immediately", () => {
  const { repo, notifier, service } = setup();
  repo.addPatient(patient("p-high", "high"));
  service.onHelpDetected("p-high");
  assert.deepEqual(notifier.rolesFor("p-high").sort(), ["dispatcher", "family_caregiver"]);
});

test("standard patient alerts caregiver first, escalates to hospital after the timeout", () => {
  const { repo, notifier, clock, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  service.onHelpDetected("p-std");
  assert.deepEqual(notifier.rolesFor("p-std"), ["family_caregiver"]);

  clock.advance(DEFAULT_CONFIG.escalationTimeoutMs);
  assert.ok(notifier.rolesFor("p-std").includes("dispatcher"), "hospital notified on escalation");
});

test("a caregiver-first alert carries its escalation deadline, cleared once handled", () => {
  const { repo, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  const alert = service.onHelpDetected("p-std");
  assert.equal(alert.escalatesAt, 1_000 + DEFAULT_CONFIG.escalationTimeoutMs);

  const acked = service.acknowledge(alert.id, "nurse-1");
  assert.equal(acked.escalatesAt, undefined, "deadline cleared on acknowledge");
});

test("a high-dependency alert has no escalation deadline (hospital is notified at once)", () => {
  const { repo, service } = setup();
  repo.addPatient(patient("p-high", "high"));
  const alert = service.onHelpDetected("p-high");
  assert.equal(alert.escalatesAt, undefined);
});

test("escalation clears the deadline when it fires", () => {
  const { repo, clock, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  const alert = service.onHelpDetected("p-std");
  clock.advance(DEFAULT_CONFIG.escalationTimeoutMs);
  assert.equal(repo.getAlert(alert.id)?.escalatesAt, undefined);
});

test("acknowledging before the timeout cancels escalation", () => {
  const { repo, notifier, clock, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  const alert = service.onHelpDetected("p-std");

  service.acknowledge(alert.id, "nurse-1");
  clock.advance(DEFAULT_CONFIG.escalationTimeoutMs * 2);
  assert.equal(notifier.rolesFor("p-std").includes("dispatcher"), false, "no escalation after ack");
});

test("cancel gesture inside the retract window flips the alert to a false alarm", () => {
  const { repo, clock, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  const alert = service.onHelpDetected("p-std");

  clock.advance(DEFAULT_CONFIG.retractWindowMs - 1_000);
  const cancelled = service.onCancelGesture("p-std");
  assert.equal(cancelled?.status, "cancelled");
  assert.equal(cancelled?.outcome, "false_alarm");

  // escalation must not fire afterwards
  clock.advance(DEFAULT_CONFIG.escalationTimeoutMs);
  assert.equal(repo.getAlert(alert.id)?.status, "cancelled");
});

test("cancel gesture after the window is a no-op (a real emergency is never retracted late)", () => {
  const { repo, clock, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  service.onHelpDetected("p-std");

  clock.advance(DEFAULT_CONFIG.retractWindowMs + 1_000);
  const res = service.onCancelGesture("p-std");
  assert.notEqual(res?.status, "cancelled");
});

test("repeat HELP while an alert is open raises the counter, no second alert", () => {
  const { repo, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  service.onHelpDetected("p-std");
  service.onHelpDetected("p-std");
  service.onHelpDetected("p-std");

  const open = repo.listAlerts().filter((a) => a.patientId === "p-std");
  assert.equal(open.length, 1);
  assert.equal(open[0]?.repeatCount, 2);
});

test("device disconnect notifies the caregiver", () => {
  const { repo, notifier, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  service.onDeviceHealth("p-std", { connected: false, batteryPct: null, lastSampleT: null });
  assert.ok(notifier.sent.some((s) => s.event.type === "device_offline" && s.role === "family_caregiver"));
});

test("low battery also notifies the caregiver; a healthy heartbeat does not", () => {
  const { repo, notifier, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  service.onDeviceHealth("p-std", { connected: true, batteryPct: 10, lastSampleT: 1 });
  service.onDeviceHealth("p-std", { connected: true, batteryPct: 90, lastSampleT: 2 });
  assert.equal(notifier.sent.filter((s) => s.event.type === "device_offline").length, 1);
});

test("resolve records the outcome and closes the alert", () => {
  const { repo, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  const alert = service.onHelpDetected("p-std");
  service.resolve(alert.id, "real_emergency", "dispatcher-1");
  const saved = repo.getAlert(alert.id);
  assert.equal(saved?.status, "resolved");
  assert.equal(saved?.outcome, "real_emergency");
  // the audit log recorded who resolved it
  assert.ok(repo.listAudit().some((e) => e.action === "resolve_alert" && e.actorUserId === "dispatcher-1"));
});

test("a late acknowledge never reopens a closed alert", () => {
  const { repo, service } = setup();
  repo.addPatient(patient("p-high", "high"));
  const a = service.onHelpDetected("p-high");
  service.resolve(a.id, "real_emergency", "u-disp");
  const after = service.acknowledge(a.id, "u-care");
  assert.equal(after.status, "resolved");
  assert.equal(after.acknowledgedAt, undefined);
});

test("acknowledging a dispatched alert keeps it dispatched and records who answered", () => {
  const { repo, service } = setup();
  repo.addPatient(patient("p-high", "high"));
  const a = service.onHelpDetected("p-high");
  service.dispatch(a.id, "u-disp");
  const after = service.acknowledge(a.id, "u-nurse");
  assert.equal(after.status, "dispatched");
  assert.equal(after.acknowledgedByUserId, "u-nurse");
  assert.equal(service.acknowledge(a.id, "u-other").acknowledgedByUserId, "u-nurse", "first person kept");
});

test("the first outcome recorded stands", () => {
  const { repo, service } = setup();
  repo.addPatient(patient("p-high", "high"));
  const a = service.onHelpDetected("p-high");
  service.resolve(a.id, "real_emergency", "u-disp");
  assert.equal(service.resolve(a.id, "test", "u-other").outcome, "real_emergency");
});

test("the patient's need is stored on the open alert and broadcast", () => {
  const { repo, hub, clock, service } = setup();
  repo.addPatient(patient("p-std", "standard"));
  assert.equal(service.setNeed("p-std", "pain"), null, "no open call, nothing to attach to");
  service.onHelpDetected("p-std");
  clock.advance(2_000);
  const a = service.setNeed("p-std", "thirst");
  assert.equal(a?.need, "thirst");
  assert.equal(a?.needAt, 3_000);
  assert.equal(hub.events.at(-1)?.type, "alert_updated");
});

function answered(level: DependencyLevel = "standard") {
  const s = setup();
  s.repo.addPatient(patient("p", level));
  const id = s.service.onHelpDetected("p").id;
  s.service.acknowledge(id, "c1");
  const count = () => s.hub.events.filter((e) => e.type === "alert_realerted").length;
  return { ...s, id, count, now: () => s.repo.getAlert(id)! };
}
const LATE = DEFAULT_CONFIG.arrivalTimeoutMs;

test("on my way, then nobody arrives: caregiver and hospital are alerted again, and again", () => {
  const { clock, notifier, count, now } = answered();
  clock.advance(LATE - 1);
  assert.equal(count(), 0);
  clock.advance(1);
  assert.equal(count(), 1);
  assert.equal(now().realertReason, "late");
  assert.ok(notifier.rolesFor("p").includes("dispatcher"), "a standard patient's hospital hears about it too");
  clock.advance(LATE);
  assert.equal(count(), 2);
});

test("arriving stops the reminders and does not close the call", () => {
  const { clock, service, id, count, now } = answered();
  service.arrive(id, "c1");
  clock.advance(LATE * 5);
  assert.equal(count(), 0);
  assert.equal(now().status, "acknowledged");
  assert.equal(now().arrivedByUserId, "c1");
});

test("arriving without having answered counts as answering, and stops the escalation", () => {
  const { repo, clock, hub, service } = setup();
  repo.addPatient(patient("p", "standard"));
  const id = service.onHelpDetected("p").id;
  service.arrive(id, "c1");
  clock.advance(DEFAULT_CONFIG.escalationTimeoutMs * 10);
  assert.equal(repo.getAlert(id)!.acknowledgedByUserId, "c1");
  assert.ok(!hub.events.some((e) => e.type === "alert_escalated" || e.type === "alert_realerted"));
});

test("the patient calls again after an answer: alerted at once, but not on every press", () => {
  const { clock, service, count, now } = answered();
  service.onHelpDetected("p");
  service.onHelpDetected("p");
  assert.equal(count(), 1);
  assert.equal(now().repeatCount, 2);
  assert.equal(now().realertReason, "recalled");
  clock.advance(DEFAULT_CONFIG.recallGapMs);
  service.onHelpDetected("p");
  assert.equal(count(), 2);
});

test("the patient calls again after somebody arrived or an ambulance was logged: still alerted", () => {
  const a = answered();
  a.service.arrive(a.id, "c1");
  a.service.onHelpDetected("p");
  assert.equal(a.count(), 1);
  const b = answered();
  b.service.dispatch(b.id, "d1");
  b.clock.advance(LATE * 2);
  assert.equal(b.count(), 0, "no arrival reminder once the hospital has decided");
  b.service.onHelpDetected("p");
  assert.equal(b.count(), 1);
});

test("after a re-alert someone else can take over; the first answer time is kept", () => {
  const { clock, service, id, count, now } = answered();
  assert.equal(service.acknowledge(id, "other").acknowledgedByUserId, "c1", "not before the re-alert");
  clock.advance(LATE);
  service.acknowledge(id, "other");
  assert.equal(now().acknowledgedByUserId, "other");
  assert.equal(now().acknowledgedAt, 1_000);
  assert.equal(now().renewedAt, 1_000 + LATE);
  assert.equal(now().realertAt, undefined);
  clock.advance(LATE);
  assert.equal(count(), 2, "the new person is given the same time");
});

test("a dangerous need shortens the wait; closing or cancelling ends it", () => {
  const a = answered();
  a.service.setNeed("p", "breath");
  a.clock.advance(DEFAULT_CONFIG.dangerArrivalMs);
  assert.equal(a.count(), 1);
  a.service.resolve(a.id, "test", "d1");
  a.clock.advance(LATE * 3);
  assert.equal(a.count(), 1);
  const b = answered();
  b.service.onCancelGesture("p");
  b.clock.advance(LATE * 3);
  assert.equal(b.count(), 0);
});
