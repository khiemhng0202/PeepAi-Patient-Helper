# Decisions

What was decided and why. Settled during the grill or chosen as a technical
detail. Open items live in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

## Product

- **D1 Vertical tracer first.** Build a thin end-to-end slice (simulated bite to
  a screen) before deepening each layer, so there is a running demo early and
  integration risk shows up at the start.
- **D2 One pipeline for ward and home.** A single alert pipeline. `locationType`
  (ward or home) on the patient profile drives routing and escalation. No forked
  codebase.
- **D3 Humans dispatch, not the app.** v1 never auto-dispatches or directly
  requests an ambulance. The dashboard surfaces the alert; a staff member
  decides and acts, including calling 115. "Ambulance dispatched" is a status a
  person sets. This keeps us clear of automated medical dispatch and the medical
  device line.
- **D4 Presets and cancel.** Ship four HELP presets: double bite, triple bite,
  long clench, bite-pause-bite. The cancel gesture is per patient and forced to
  be structurally different from the HELP pattern. The default cancel is the long
  clench (a hold), which can never be confused with the bite-based HELP patterns.
- **D5 Clinician approval only.** A pattern goes live only after a doctor or
  nurse approves it. A family caregiver can run calibration and propose, but
  cannot approve. Approver identity, role, and time are logged.
- **D6 Involuntary jaw movement.** The involuntary-jaw-activity flag steers the
  recommender away from fast rhythmic patterns toward bite-pause-bite, always
  shows the simulated false-alarm rate, and hard-gates a pattern over the
  false-alarm ceiling behind a logged clinician override. The flag is an input to
  pattern choice only, never a diagnosis.
- **D7 Send immediately, then retract.** On HELP detection the alert is sent at
  once with no pre-send countdown. It is provisional for a retract window during
  which the cancel gesture pulls it back as a false alarm. A real emergency is
  never delayed. Default window 10 seconds, configurable per patient (see
  OPEN_QUESTIONS).
- **D8 Escalation.** High-dependency patients alert the hospital and caregiver at
  t=0. Everyone else alerts the caregiver first and escalates to the hospital if
  no acknowledgement within the timeout (default 60 seconds, configurable).
  Device-offline and low-battery warnings go straight to the caregiver.
- **D9 Repeat triggers coalesce.** While an alert is open, more HELP gestures
  raise a repeat counter and the visible urgency on the existing alert instead of
  creating a new one. A new alert starts only after the current one resolves.
- **D10 False-alarm scoring is patient-specific.** Bruxism grinding is only
  counted as normal activity for patients flagged with involuntary jaw movement,
  so a normal patient's double-bite rate is not inflated by activity they do not
  produce.

## Technical

- **D11 Stack.** Node + TypeScript with Fastify, PostgreSQL via Drizzle, Socket.IO
  for the dashboard, Expo push for the caregiver app, SMS behind a mocked
  interface. Web dashboard on Vite + React + TypeScript + Tailwind, no SSR.
  Monorepo on pnpm workspaces plus Turborepo with a shared `@peep/types` package
  and docker compose for Postgres.
- **D12 Auth.** Mock authentication with seeded role accounts and JWT sessions,
  every role gate enforced on the server. `PartnerAuthAdapter` stubs the VNPT
  login and subscription check. No real identity provider in v1.
- **D13 Erasable TypeScript, no build for the core.** The core is written in
  erasable TypeScript (string unions, no enums) so Node runs the `.ts` sources
  and tests directly with native type stripping. Tests use Node's built-in
  runner, so M1 needs no test framework and no network.
- **D14 Patterns as data.** Cue patterns are data objects the detector reads, not
  hard-coded logic, so presets and per-patient patterns use one code path and a
  trained model can replace the rules later.
- **D15 VNPT AI as the engine name.** The pattern recommender is branded VNPT AI.
  v1 is rule-based behind the `PatternExplainer` interface; the real VNPT AI model
  drops in through that interface when it is provided. Every suggestion still
  needs clinician approval (D5), whatever produces it.
- **D16 Scripted demo for round one.** `PEEP_DEMO=1` plays a timeline of made-up
  patients against the alert service so the dashboard shows the full flow on its
  own. Demo mode shortens the retract and escalation windows so both are visible
  in one viewing. No real sensor data and no real patient data.
- **D17 One Expo app, two roles.** The patient and caregiver share a single Expo
  (React Native, TypeScript) app with a role picker, rather than two apps. It is
  Vietnamese-first with an English toggle and shares the dashboard palette through
  one `theme.ts`, so a redesign is one file. The patient's call runs the real
  detector on the backend through `/simulate`, so a deliberate gesture fires and
  ordinary activity does not.
- **D18 Hoisted node-linker for Expo.** Metro cannot resolve pnpm's nested
  transitive deps (for example `@babel/runtime`), so the repo sets
  `node-linker=hoisted` in `.npmrc`. This is the Expo-recommended pnpm setup and
  leaves the backend, core, and dashboard working.
- **D19 Caregiver accounts and patient pairing.** A caregiver registers with a
  display name, phone and password (`/auth/register`, `family_caregiver` only).
  Phones are normalised so `0901234567` and `+84901234567` are one account,
  passwords are at least 8 characters and hashed with `scrypt` from
  `node:crypto`. The patient's phone cannot log in on its own: the caregiver
  makes a one-time 6-digit code (10-minute expiry, a new code cancels the old),
  the patient enters it (`/auth/pair`) and confirms their name, and gets a
  90-day session bound to that one patient. The mock staff and demo accounts
  (`disp1`, `care1`, `pat1`, …) still work, so the dashboard login is unchanged.
  Accounts live in memory and are lost on restart until Postgres is wired.
- **D20 Access resolved on the server, socket staff-only.** Routes that take a
  patient or alert id resolve the patient from the account, never from an id the
  phone sends: a patient reaches only their own linked record (help, simulate,
  signal, cancel, health), a caregiver only linked patients and their alerts
  (including `/ack`), staff keep their access. The Socket.IO alert feed now
  requires a staff token on connection; the dashboard sends it. The patient and
  caregiver apps poll and never use the socket.
- **D21 Patient calls through `/help` directly.** The patient's GỌI CỨU button
  fires `/help` rather than the detector path, so it still works when the sensor
  does not (updates the `/simulate` detail in D17). The two mobile roles now
  have purpose-built homes: one patient screen for the paired patient only (no
  picker), a three-tab caregiver home (alerts, patients + add-patient wizard,
  SmartBot). SmartBot answers from on-phone data behind one function, never
  opens the staff `/assistant` route, and never gives medical advice. Text uses
  Be Vietnam Pro, numbers use Inter, loaded with `expo-font`.
