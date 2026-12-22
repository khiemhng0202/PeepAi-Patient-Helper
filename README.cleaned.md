# PEEP

A hands-free HELP alert for patients who cannot speak or use their hands.

A patient wears a small jaw sensor. Each patient has their own cue pattern, for
example two firm bites within 1.5 seconds, picked from a preset list or
recommended from their profile. When the patient makes that pattern, PEEP
recognises it as a HELP signal and alerts the people responsible for them: the
hospital dispatch team and the patient's caregiver. The hospital holds the
records and decides the response, including sending an ambulance.

The pattern for each patient is chosen by **VNPT AI**. In this round the sensor
and the production AI model are not provided yet, so v1 runs on simulated sensor
data and a rule-based stand-in behind the VNPT AI name. Both swap in later behind
the same interfaces.

PEEP does not give medical advice and does not diagnose. It routes help
requests. **It does not replace the 115 emergency number.**

The hardware is not bought yet, so v1 runs on a simulated sensor. The real
sensor plugs in later behind the same `SensorSource` interface, without
rewriting the app.

## Status

| Milestone | What | State |
|-----------|------|-------|
| M0 | Monorepo, tooling, shared types, docker compose | done |
| M1 | Simulated sensor, rule-based detector, presets, pattern recommender, tests | done |
| M2 | Backend: alerts, routing, escalation, WebSocket, audit log (in-memory store; Postgres adapter pending) | done |
| M4 | Hospital dispatch dashboard (web): live queue, patient detail, acknowledge/dispatch/resolve | done |
| M3 | Patient and caregiver app (Expo, one app, two roles): call for help, retract, caregiver acknowledge | done |
| M5 | Partner stubs, demo script (3 demo patients already seeded in the backend) | partial |
| M6 | Sensor options research doc | planned |

See [PLAN.md](PLAN.md) for the architecture and data model,
[DECISIONS.md](DECISIONS.md) for what was decided and why, and
[OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) for what still needs an answer.

## What M1 gives you

The `@peep/core` package is the signal pipeline, written as pure functions so it
is easy to test and so a trained model can replace the rules later:

- **Simulated sensor** with scenario presets: idle, chewing, talking,
  swallowing, coughing, bruxism, a deliberate double or triple bite, noise, and
  disconnect.
- **Rule-based detector**: moving-average filter, amplitude hysteresis, event
  extraction (bite vs hold), and pattern matching against a cue pattern read as
  data. No pattern is hard-coded.
- **Preset library**: double bite, triple bite, long clench, and bite-pause-bite.
- **Pattern recommender**: reads the patient profile, suggests a HELP pattern
  and a structurally distinct cancel pattern, scores the suggestion on the
  simulator, and refuses to let it go live without a nurse or doctor approval.

The headline result: a patient who grinds their teeth at night (bruxism) would
get constant false alarms from a fast double bite. The recommender gives them
bite-pause-bite instead, which the simulator scores at zero false alarms per
hour while still detecting a deliberate HELP gesture.

## Requirements

- Node 22 or newer (Node 24 recommended; the detector tests run on Node's
  built-in test runner with native TypeScript, no build step).
- pnpm 9, available through corepack:

```bash
corepack enable pnpm
```

Docker is only needed later for M2 (Postgres).

## Use it

```bash
pnpm install        # link the workspace and install dev deps

pnpm demo           # run simulated scenarios through the detector
pnpm test           # run the detector and recommender test suite
pnpm typecheck      # type-check every package
```

`pnpm demo` prints, for each scenario, how many events the detector found and
whether a HELP pattern fired, then the recommender's choice for a bruxism
patient.

## Use the core in code

```ts
import {
  SimulatedSensorSource,
  defaultCalibration,
  deriveConfig,
  detect,
  getPreset,
} from "@peep/core";

const cfg = deriveConfig(defaultCalibration());
const help = getPreset("double_bite");
const cancel = getPreset("long_clench");

// Stream simulated samples and detect on a sliding buffer.
const buffer: { t: number; v: number }[] = [];
const source = new SimulatedSensorSource("double_bite", { speed: 50 });
source.start((sample) => {
  buffer.push(sample);
  const res = detect(buffer, cfg, help, cancel);
  if (res.help.matched) console.log("HELP detected");
});
```

Swap `SimulatedSensorSource` for `BleSensorSource` once the ESP32 sensor exists.
The detector and everything above it stay the same.

## Run the backend

The backend runs on an in-memory store with three seeded demo patients, so it
needs no database. It serves HTTP plus a Socket.IO channel for the dashboard.

```bash
pnpm --filter @peep/backend start      # http://localhost:4000
```

Mock accounts (password `pw`): `nurse1`, `doc1`, `disp1`, `care1`, `pat1`. A
quick end-to-end try:

```bash
# log in as a patient device and fire a HELP gesture
TOKEN=$(curl -s -X POST localhost:4000/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"pat1","password":"pw"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
curl -s -X POST localhost:4000/patients/p-ward-204/help -H "authorization: Bearer $TOKEN"

# log in as dispatch and read the live queue
DTOK=$(curl -s -X POST localhost:4000/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"disp1","password":"pw"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
curl -s localhost:4000/alerts -H "authorization: Bearer $DTOK"
```

Alert routing, the retract window, escalation timeouts, repeat coalescing, and
device-health notifications are covered by the backend test suite with virtual
time, so they run without waiting or infrastructure.

## Run the dashboard

The hospital dispatch dashboard is a Vietnamese-first web app (Vite + React). It
shows the live alert queue sorted by urgency and age, a patient detail panel, and
acknowledge, dispatch, and resolve actions. It reads the backend over HTTP and
takes live updates over Socket.IO.

```bash
pnpm --filter @peep/backend start      # terminal 1
pnpm --filter @peep/dashboard dev       # terminal 2, http://localhost:5173
```

Log in as `disp1` / `pw`. To see alerts arrive live, fire a HELP gesture with the
curl snippet above; the queue updates without a refresh. Point the dashboard at a
different backend with `VITE_API_URL`.

## Demo for judges (round one)

Run the backend with `PEEP_DEMO=1` and it plays a scripted ~25 second timeline of
made-up patients, so the dashboard fills with a real scenario on its own. The data
is simulated; there is no real sensor and no production model yet.

```bash
PEEP_DEMO=1 pnpm --filter @peep/backend start   # terminal 1
pnpm --filter @peep/dashboard dev                 # terminal 2, then log in as disp1 / pw
```

What a judge sees on the board, in order:

1. Phòng 204 (stroke) bites twice → an urgent alert (KHẨN) to the hospital and caregiver at once.
2. She bites again → the urgency count rises to ×2.
3. A patient at home who grinds their teeth at night uses bite-pause-bite → caregiver first. VNPT AI picked that pattern to avoid false alarms.
4. Phòng 211 triggers by accident, then cancels within the window → it flips to a false alarm.
5. The home alert goes unacknowledged → it escalates to the hospital on its own.
6. A nurse acknowledges Phòng 204 → dispatch → resolved as a real emergency.
7. The Phòng 211 sensor disconnects → the caregiver is warned, so a failure is never silent.

Open any patient to see the VNPT AI pattern recommendation and the acknowledge,
dispatch, and resolve controls.

## Run the mobile app

One Expo app serves both people. On open it asks "Bạn là ai?" and splits by role.
It is Vietnamese-first with an English toggle, uses Be Vietnam Pro for text and
Inter for numbers, and shares the dashboard's palette through one `theme.ts`.

```bash
pnpm --filter @peep/backend start   # terminal 1
pnpm --filter @peep/mobile web       # terminal 2, opens in the browser (press w)
```

- **Caregiver** registers or logs in with a phone and password, adds patients
  through a short wizard, and hands the patient's phone a one-time 6-digit code.
  Home is three tabs: alerts (open and history, with the escalation countdown and
  one-tap calls where masked numbers are not callable), patients (each with the
  live signal, pattern, contacts and a pairing code), and SmartBot.
- **Patient** enters the caregiver's code, confirms their name, and gets a
  90-day session for that one patient. Home is a single screen: a large GỌI CỨU
  button that fires `/help` directly (so it works even when the sensor does not),
  the live jaw signal, their pattern, and SmartBot. After a call it shows the
  status (sent, who is coming, hospital notified) and the cancel window.

SmartBot answers a fixed set of questions from the app's own data (who is coming,
how to call, sensor state); it gives no medical advice and sends no patient data
to an outside AI.

The login is remembered across restarts (`expo-secure-store` on phones,
`sessionStorage` on web). For a quick demo without registering, start with
`EXPO_PUBLIC_DEMO=1` to show a "Dùng tài khoản demo" link (caregiver `care1`,
patient `pat1`).

Accounts and pairings live in memory and are **lost when the backend restarts**,
until Postgres is connected (M2). Expo in a pnpm monorepo needs a flat
`node_modules`, so the repo sets `node-linker=hoisted` in `.npmrc`. Point the app
at a backend with `EXPO_PUBLIC_API_URL`.

## Layout

```
packages/
  types/   @peep/types    shared domain types (one source of truth)
  core/    @peep/core      sensor sim + detector + presets + recommender (+ tests)
apps/
  backend/ @peep/backend   alert lifecycle, routing, escalation, HTTP + Socket.IO
  mobile/  @peep/mobile     patient + caregiver app (Expo, one app two roles)
  dashboard/ @peep/dashboard hospital dispatch dashboard
docs/                      sensor-options.md (M6)
```

## Safety and privacy

Health data is sensitive personal data under Vietnam's Personal Data Protection
Law. v1 uses synthetic seed data only. No real patient data goes in the repo,
and secrets live in `.env`, never committed. Consent screens, encryption, and
the viewer audit log are part of M2 to M4. Data residency and medical device
classification are open legal questions tracked in OPEN_QUESTIONS.md and are not
decided here.
