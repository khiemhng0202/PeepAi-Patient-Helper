# PEEP plan

The build order, architecture, and data model for v1. Decisions settled during
the grill are recorded in [DECISIONS.md](DECISIONS.md); unresolved choices are in
[OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

## Build order

A thin vertical slice reaches a screen first, then each layer deepens behind it.
This gives a running demo early and surfaces integration risk at the start
rather than at M4.

1. **M0** monorepo, tooling, shared types, docker compose. **Done.**
2. **M1** simulated sensor, rule-based detector, presets, recommender, tests. **Done.**
3. **M2** backend: alert lifecycle, routing, escalation, WebSocket, push and SMS mocks, audit log. **Done** (in-memory store; the Drizzle/Postgres adapter is declared but not yet wired).
4. **M3** patient and caregiver app (Expo, one app with two roles). **Done** (call for help through the real detector, retract window, caregiver acknowledge; verified on web).
5. **M4** hospital dispatch dashboard (web). **Done** (live queue, patient detail, acknowledge/dispatch/resolve over HTTP + Socket.IO).
6. **M5** partner stubs, seed data, end-to-end demo script with measured latency.
7. **M6** sensor options research doc.

## Architecture

```mermaid
flowchart TD
  subgraph device["Patient device"]
    sensor["SensorSource\n(SimulatedSensorSource now,\nBleSensorSource later)"]
    detector["Detector (pure)\nfilter, events, pattern match"]
    sensor -->|samples| detector
  end

  subgraph patientapp["Patient app (Expo)"]
    detector -->|HELP / cancel| alertclient["Alert client\nhaptic + sound, retract window"]
  end

  subgraph backend["Backend (Node + Fastify)"]
    api["REST + WebSocket"]
    routing["Routing + escalation"]
    db[("PostgreSQL\npatients, alerts, audit")]
    alertclient -->|create alert| api
    api --> routing
    api --> db
    routing --> db
  end

  subgraph recipients["Recipients (v1)"]
    caregiver["Caregiver app (Expo)\nacknowledge, on my way, call"]
    dashboard["Hospital dashboard (web)\nqueue, assign, dispatch, resolve"]
  end

  routing -->|push| caregiver
  routing -->|WebSocket| dashboard
  caregiver -->|acknowledge| api
  dashboard -->|dispatch / resolve| api

  subgraph partners["Partner stubs (mocked v1)"]
    vnpt["PartnerAuthAdapter\n(VNPT login + subscription)"]
    his["HisAdapter\n(patient records)"]
  end
  api -.-> vnpt
  api -.-> his
```

## Alert flow

1. The detector recognises the patient's HELP pattern on a sliding sample buffer.
2. The phone gives haptic and sound feedback at once, so the patient knows it was caught.
3. The alert is **sent immediately** and marked provisional for a short retract
   window. The patient's cancel gesture inside the window flips it to a false
   alarm and tells the recipients. A real emergency is never delayed.
4. Routing by profile:
   - high-dependency patients alert the hospital and caregiver at the same time;
   - everyone else alerts the caregiver first, escalating to the hospital if no
     one acknowledges within the timeout.
5. Repeated HELP gestures while an alert is open raise a repeat counter on the
   same alert rather than creating a new one.
6. Device health: a heartbeat from the sensor and phone. Disconnect or low
   battery notifies the caregiver, because a silent failure is the worst outcome.

## Data model

Defined once in `@peep/types` and imported everywhere. Core entities:

- **User** with a `Role` of patient, family_caregiver, nurse, doctor, or dispatcher.
- **PatientProfile**: dependency level, location type (ward or home), conditions,
  the involuntary-jaw-activity flag, jaw control, fatigue, hospital, caregivers,
  emergency contacts, location, the active help and cancel pattern ids, and calibration.
- **CuePattern**: an ordered list of bite and hold elements with gap and
  completion-window tolerances. Patterns are data, never code.
- **Calibration** and **DetectorConfig**: per-patient thresholds derived from a
  recording of resting signal and bite strength.
- **PatternSuggestion** and **PatternApproval**: the recommender's output and the
  clinician sign-off that lets it go live.
- **Alert**: status (created, delivered, acknowledged, dispatched, resolved,
  cancelled), repeat count, the provisional retract window, timestamps,
  outcome (real emergency, false alarm, test), and who was notified.
- **AuditLogEntry**: who did or saw what, and when.
- **PartnerAuthAdapter** and **HisAdapter**: interfaces, mocked in v1.

## Detector design

Kept as pure functions so it is testable and swappable for a model later:

- `extractEvents(samples, cfg)` filters with a moving average, then walks the
  signal with amplitude hysteresis to produce discrete bite and hold events.
- `matchPattern(events, pattern)` checks the ordered element kinds, the
  inter-event gaps, and the total completion window.
- The recommender scores a pattern by running the simulator's normal-activity
  scenarios through the detector and counting false matches per hour, and checks
  recall by detecting a synthesised deliberate gesture.

To train a model later, log feature windows and alert outcomes. The
`SensorSource` interface and the detector signature stay the same.

## Risks

- **Involuntary jaw movement** (bruxism, seizures, tremor) can look like a HELP
  pattern. Handled by steering those patients to bite-pause-bite and hard-gating
  risky patterns behind a logged clinician override. Tracked for real-signal
  validation once hardware exists.
- **Missed alert** is the worst failure. Escalation timeouts, device-health
  heartbeats, and the audit log reduce it; liability is an open legal question.
- **Medical device classification** under Decree 98/2021 and data residency
  under Law 91/2025 need legal review. The app routes requests and never
  diagnoses, which is the design stance that keeps us on the safe side.
- **Simulator fidelity**: v1 results are from synthetic signals. Real sensor data
  will shift thresholds, which is why calibration is per patient and the
  detector interface is swappable.
