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
