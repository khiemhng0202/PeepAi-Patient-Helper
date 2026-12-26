# PEEP AI — Hands-Free Patient Help Alert

A hands-free HELP system for patients who cannot speak or use their hands. The patient wears a small jaw sensor and performs a personal bite pattern — PEEP recognises it and immediately alerts the hospital dispatch team and the patient's family caregiver. No words, no hands required.

The gesture pattern for each patient is chosen by **VNPT AI**. In this round the hardware sensor and the production AI model are not yet delivered, so v1 runs on simulated sensor data with a rule-based stand-in behind the VNPT AI name. Both swap in later behind the same interfaces without rewriting the app.

> **PEEP does not give medical advice and does not replace the 115 emergency number.**

---

## Diagrams

Open these files in a browser after cloning the repo.

| Diagram | File |
|---------|------|
| System architecture | `docs/architecture.html` |
| User and feature workflow | `docs/workflow.html` |

The architecture diagram shows how the mobile app, hospital dashboard, backend API, alert domain service, and shared sensor packages connect. The workflow traces the full journey from caregiver account setup through patient pairing, jaw gesture detection, alert creation, the 10-second retract window, escalation routing, and resolution.

---

## How it works

1. A family caregiver registers on the mobile app, adds the patient (VNPT AI picks the right bite pattern for that patient's profile), and generates a one-time 6-digit pairing code.
2. The patient types the code into the mobile app and gets a 90-day session tied to their record.
3. When the patient performs their bite pattern, the app fires a HELP request to the backend.
4. The backend creates a provisional alert. Within the first 10 seconds the patient can cancel it (false alarm). After that it is delivered.
5. Family caregiver receives a push notification and can acknowledge in the app.
6. For standard patients, if nobody acknowledges within 60 seconds the alert automatically escalates to the hospital dispatcher. High-dependency patients skip the wait and reach both caregiver and dispatcher at once.
7. Hospital staff acknowledge, mark a team as dispatched, and close the alert with an outcome.

The hospital dashboard (web) shows the live alert queue with urgency sorting and takes real-time updates over WebSocket so the screen never needs a manual refresh.

---

## Monorepo layout

```
packages/
  types/      @peep/types      shared domain types (single source of truth)
  core/       @peep/core       sensor simulation, detector, gesture presets, recommender

apps/
  backend/    @peep/backend    REST API + Socket.IO, alert lifecycle, escalation, audit log
  dashboard/  @peep/dashboard  hospital dispatch web app (React + Vite)
  mobile/     @peep/mobile     patient + caregiver app (Expo, one app two roles)

docs/
  architecture.html            interactive system architecture diagram
  workflow.html                interactive user and feature workflow diagram
```

---

## Requirements

- Node 22 or newer (Node 24 recommended)
- pnpm 9 via corepack:

```bash
corepack enable pnpm
```

---

## Run locally

### 1. Install

```bash
pnpm install
```

### 2. Backend

Runs on an in-memory store with demo patients already seeded. No database needed.

```bash
pnpm --filter @peep/backend start
# API available at http://localhost:4000
```

### 3. Hospital dashboard

```bash
pnpm --filter @peep/dashboard dev
# Opens at http://localhost:5173
```

Log in with any demo account (password `pw`): `disp1`, `nurse1`, `doc1`.

### 4. Mobile app (patient + caregiver)

```bash
pnpm --filter @peep/mobile web
# Opens in the browser (press w in the terminal)
```

Point the mobile app at a different backend with `EXPO_PUBLIC_API_URL`.

---

## Demo accounts

| Username | Role | Password |
|----------|------|----------|
| `disp1` | Hospital dispatcher | `pw` |
| `nurse1` | Nurse | `pw` |
| `doc1` | Doctor | `pw` |
| `care1` | Family caregiver | `pw` |
| `pat1` | Patient (pre-paired) | `pw` |

For a guided demo start the backend with `PEEP_DEMO=1`. It plays a scripted 25-second timeline of alerts so the dashboard fills on its own:

```bash
PEEP_DEMO=1 pnpm --filter @peep/backend start   # terminal 1
pnpm --filter @peep/dashboard dev                # terminal 2 — log in as disp1 / pw
```

What the demo shows, in order:

1. Phòng 204 (stroke patient) bites twice — urgent alert to hospital and caregiver simultaneously.
2. She bites again — repeat count rises.
3. A home patient who grinds at night uses bite-pause-bite — VNPT AI picked that pattern to avoid false alarms from bruxism.
4. Phòng 211 triggers by accident, then cancels in the retract window — flips to false alarm.
5. The home alert goes unacknowledged — escalates to the hospital automatically after 60 seconds.
6. A nurse acknowledges Phòng 204 → dispatches → resolves as a real emergency.
7. The Phòng 211 sensor disconnects — caregiver is warned, so a device failure is never silent.

---

## Run tests

```bash
pnpm test        # detector and recommender unit tests (no infrastructure needed)
pnpm typecheck   # type-check every package
pnpm demo        # print detector output for each simulated scenario
```

---

## Deploy

Three pieces, three hosts.

### Backend → Render (Docker)

`apps/backend/Dockerfile` runs the Fastify server directly from TypeScript (no build step). `render.yaml` is a Render Blueprint.

- Render → **New → Blueprint** → pick this repo.
- Required env var: `JWT_SECRET` (Render can generate one). `PORT` is set automatically.
- Health check endpoint: `GET /health`.

### Dashboard and patient app → Vercel

`vercel.json` at the repo root runs `pnpm build:site`, which builds the dashboard into `apps/dashboard/dist` and the patient and caregiver app (web export, demo login on) into `apps/dashboard/dist/app`. One site serves three pages: the dashboard at `/`, the app at `/app`, and a guided demo for judges at `/demo` that runs both side by side (`apps/dashboard/src/demo`).

`/play` opens that page on the presentation: the real apps play the whole workflow by themselves in about 80 seconds, in Vietnamese or English (`?lang=vi`, `?lang=en`). It needs no server. Each visitor gets a private in-browser backend (`apps/backend/src/sandbox.ts`), and `sandbox.test.ts` checks that it answers like the real one. The steps are in `apps/dashboard/src/demo/script.ts`; the phone buttons are named through the app's own strings.

- Vercel → **Add New → Project** → import this repo.
- Required env var: `VITE_API_URL` = your Render backend URL.

### Mobile app

The app is extracted to its own Expo repo (`PeepAi-Mobile`) with types vendored in. Set `EXPO_PUBLIC_API_URL` to the Render backend URL.

- Native builds: EAS (`eas build`) or `expo start`.
- Web export: `pnpm export:web` → `dist`, host on Vercel (framework: other, output directory `dist`).
- Add `EXPO_PUBLIC_DEMO=1` to show a demo login shortcut.

> **Data note:** accounts, pairings, and alerts are stored in memory and reset on every backend restart until Postgres is connected. The Drizzle schema is ready in `apps/backend/src/adapters/schema.ts`.

---

## Safety and privacy

Health data is sensitive personal data under Vietnam's Personal Data Protection Law. v1 uses synthetic seed data only. No real patient data is in this repository and secrets are never committed. Consent screens, encryption, and the full audit log are planned for the next phase.
