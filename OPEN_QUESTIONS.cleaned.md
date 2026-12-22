# Open questions

Choices that affect safety, cost, or the product and are not ours to settle
silently. Settled items move to [DECISIONS.md](DECISIONS.md).

## Defaults in use, pending confirmation

- **Cancel (retract) window length.** Default 10 seconds. Longer gives more time
  to catch a false alarm; it does not delay a real alert, since the alert is sent
  immediately and only retracted (D7). Needs a clinician's view on the right
  default.
- **Escalation timeout.** Default 60 seconds for caregiver-then-hospital (D8).
  Needs confirmation against real ward and home response times.
- **Preset timings.** Double bite completes within 1.5 s; bite-pause-bite needs a
  gap of 700 to 2000 ms; long clench holds at least 1.5 s. Starting values,
  likely to move with real sensor data.
- **False-alarm ceiling.** The rate above which a pattern needs a logged clinician
  override. No default set yet; pick one with clinicians once real data exists.

## Needs a decision from the business or clinicians

- **Who approves an AI-suggested pattern.** We require a doctor or nurse (D5).
  Confirm whether a family caregiver may ever approve for home patients.
- **No approval screen yet.** When a caregiver adds a patient, the suggested
  pattern is shown marked "Mẫu đề xuất, chờ bác sĩ hoặc điều dưỡng duyệt", but
  there is no screen for a doctor or nurse to actually approve it, and nothing
  blocks the pattern from being used meanwhile (fine for the demo, not for real
  use). Build the clinician approval flow: who sees the queue of pending
  patterns, and how approval gates a pattern going live.
- **Ward vs home response.** One pipeline (D2), but confirm the exact escalation
  target for home patients: caregiver then hospital, or caregiver then 115.
- **Patients with bruxism or seizures.** Steering plus the override gate (D6) is
  the software stance. Confirm the clinical policy for enrolling them at all.
- **Ambulance requests.** v1 only surfaces to staff (D3). Confirm whether a
  piloting hospital will accept ambulance requests from the app or only via 115.

## Needs legal review (do not decide)

- **Data residency** for health data under Law 91/2025.
- **Medical device classification** under Decree 98/2021.
- **Liability when an alert is missed.**

## Business (out of build scope, tracked)

- VNPT subscription price, hospital fees, and the revenue split.
- Which hospital pilots, and whether it already runs VNPT HIS.
