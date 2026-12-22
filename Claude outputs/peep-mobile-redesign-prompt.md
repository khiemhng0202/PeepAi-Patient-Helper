# PEEP mobile app: real accounts and one app per persona

Redesign and rebuild the PEEP mobile app (`apps/mobile`) and the server parts it needs (`apps/backend`). When you finish, a caregiver can register, add a patient and hand over a code, and the patient's phone shows only that patient.

## Before you edit

1. Run `git status`. If there are uncommitted changes, stop and ask me to commit them first. Then work on a new branch. Do not commit or push unless I ask.
2. Read `DECISIONS.md`, `OPEN_QUESTIONS.md`, `design/peep/tokens.css`, `design/peep/k1.html`, `design/peep/p1.html`, `apps/mobile/src/*`, `apps/backend/src/server.ts`, `apps/backend/src/auth.ts`, and `ChatBox.tsx`, `SignalMonitor.tsx` and `index.css` in `apps/dashboard/src`.
3. Run `pnpm typecheck` and `pnpm test`, and note the result as your baseline.
4. Reply with a plan of at most 10 lines, then start. Ask me only if something would change safety or what gets built.

## The two people

The patient cannot speak or use their hands and may have low vision. The phone sits near them, already logged in. A helper may touch it for them. They need to know three things: the sensor is listening, their call went out, and someone is coming.

The caregiver is a family member or helper, often tired and doing something else. They need to know who needs help, where, for how long, and what to press.

## Part 1. Server

The store stays in memory for now. Keep all seeded demo patients and staff accounts working.

Accounts:

- `POST /auth/register` with display name, phone and password. It creates a `family_caregiver` only. Refuse any other role.
- `POST /auth/login` accepts a phone number or the existing demo usernames, so the dashboard login does not change.
- Treat `0901234567` and `+84901234567` as the same phone number. Passwords need at least 8 characters and are hashed with `scrypt` from `node:crypto`. Never log passwords or codes.
- Link `pat1` to `p-ward-204`. Keep `care1` linked to all 8 demo patients.

Pairing a patient's phone:

- `POST /caregiver/patients` creates a patient linked to that caregiver. Move the logic of `POST /patients` into one shared function so both use the same pattern recommender.
- `POST /caregiver/patients/:id/pair-code` returns a random 6-digit code that works once and expires after 10 minutes. A new code cancels the old one.
- `POST /auth/pair` with the code returns a patient session for that one patient. It lasts 90 days, because the patient cannot log in again alone.
- Limit failed attempts on login and pairing, per phone number and per IP address.

Reading data:

- `GET /me` returns the account. For a patient it includes their own profile. For a caregiver it includes their linked patients.
- `GET /me/alert` returns the patient's open or most recent alert, with the name and role of whoever answered and the time.
- Store the last `SensorHealth` for each patient and return it with the profile.
- `GET /patients/:id/signal` takes `view=live` or `view=pattern`. Live follows the dashboard rule: a flat baseline when calm, bite spikes while calling. Pattern shows the patient's own gesture as a lesson.

Access rule, on every route that takes a patient or alert id:

- A patient reaches only their own record. Find the patient from the account on the server and never trust an id sent by the phone.
- A caregiver reaches only linked patients and their alerts. This includes `/alerts/:id/ack`, which today accepts any caregiver.
- Staff keep the access they have now.
- Today any `patient` login can read or trigger any patient. Close that gap on `/help`, `/simulate`, `/signal`, `/cancel` and `/health`.
- Socket.IO sends every alert to anyone who connects, with no login. Require a staff token on connection and send it from the dashboard. The mobile app keeps polling and does not use the socket.

Two existing tests use `pat1` on other patients (`p-home-brux` and `p-ward-211`). Change them to a suitable account. Do not loosen the access rule to make them pass.

## Part 2. Screens before login

- "Bạn là ai?" with two large cards: "Tôi là bệnh nhân" and "Tôi là người chăm".
- Caregiver: "Đăng nhập" and "Đăng ký" on one screen. Registration asks for name, phone and password only. Errors sit under the field and say how to fix them.
- Patient: "Nhập mã từ người chăm", with six large boxes and the number keyboard. Then confirm "Bạn là Nguyễn Thị A?" before opening the home screen, so the wrong phone is never paired.
- The app remembers the login after a restart, using `expo-secure-store` on phones and `sessionStorage` on web (secure store does not run there), and opens straight on the right home screen.
- If a patient's session ends, never fail silently. Show a full screen: "Điện thoại này đã đăng xuất. Nhờ người chăm nhập mã mới. Nếu cần giúp ngay, hãy gọi 115."

## Part 3. Patient home

One screen with no tabs. It shows this patient and nobody else. Remove the patient picker and the "Nhai" and "Nói" test buttons from it.

From top to bottom:

1. Their name, their location, and a sensor chip: connected, low battery, or lost. If the battery level is unknown, show "Cảm biến mô phỏng" and no percentage.
2. "GỌI CỨU", a solid red circle at least 220px wide. It sends the alert directly through `/help`, so it still works when the sensor does not.
3. "Tín hiệu hàm của bạn": the live signal in a deep teal card with a mint line, the threshold line, a time axis and the label "Mô phỏng". Under it, the name of their pattern and one sentence on how to do it.
4. A "Hỏi SmartBot" button, 64px tall.

Items 1 and 2 and the top of the signal card must fit on a 390 x 844 screen without scrolling.

After a call, the red button is replaced by a status that stays until the alert is closed:

- "ĐÃ GỬI", with the cancel button "HỦY (báo giả)" and a countdown taken from `provisionalUntil` on the server.
- When a caregiver presses "Tôi đang đến": "[Tên] đang đến", with the time.
- When hospital staff answer: "Bệnh viện đã nhận cuộc gọi", with the time. Staff answering does not mean someone is walking to the room, so do not say "đang đến".
- When staff record an ambulance: "Bệnh viện đã ghi nhận điều xe". PEEP does not call it.
- A "GỌI LẠI" button is always there. It raises the repeat count on the same alert.
- If sending fails: "Chưa gửi được. Hãy bấm lại, hoặc nhờ người bên cạnh gọi 115." The red button stays ready.

If the sensor is lost, show "Mất cảm biến. Hãy dùng nút GỌI CỨU." above the button. Logging out needs a confirmation that says calls will stop working on this phone.

## Part 4. Caregiver home

Greet them by name. Use a bottom bar with three tabs: "Cảnh báo", "Bệnh nhân" and "SmartBot". If a new alert arrives on another tab, show a solid red bar at the top that opens it.

- Cảnh báo has two views, "Đang mở" and "Lịch sử". Open alerts keep today's content: name, place, waiting time, "Tôi đang đến", the timer until the hospital is told, and one-tap calls. Masked numbers such as `090xxxxxxx` must not look callable. History shows the date, how long it lasted, the result and who answered.
- Bệnh nhân lists only linked patients, calling ones first. A patient's page has their profile, sensor status, live signal, pattern, emergency contacts and "Tạo mã cho điện thoại bệnh nhân".
- Thêm bệnh nhân has three short steps: who they are, where they are and who to call, then jaw movement and conditions. It ends with the suggested pattern and the pairing code in large digits.
- With no patients yet, show one clear action: "Thêm bệnh nhân đầu tiên".

A caregiver cannot approve a pattern (decision D5). For patients they add, show "Mẫu đề xuất, chờ bác sĩ hoặc điều dưỡng duyệt". There is no approval screen yet, so add that to `OPEN_QUESTIONS.md`.

## Part 5. SmartBot

Match the dashboard's box: the same VNPT SmartBot logo and message bubbles. On the phone it has large question buttons and no typing in this version. Label it "Câu trả lời có sẵn".

- Patient questions: "Ai đang đến giúp tôi?", "Tôi gọi cứu bằng cách nào?", "Cảm biến có hoạt động không?", "Gọi nhầm thì hủy thế nào?"
- Caregiver questions: "Ai đang cần giúp?", "Khi nào bệnh viện được báo?", "Mẫu cắn của [tên] là gì?", "Mất cảm biến thì làm gì?"

Build each answer on the phone from real app data. If the data is missing or old, say so. Put all answers behind one function, so a real AI can replace it later. Do not open the staff `/assistant` route to these roles, and send no patient data to an outside AI.

SmartBot never gives medical advice and never says help is coming unless someone has answered. "GỌI CỨU" stays visible on the patient's SmartBot screen.

## Look

Match the hospital dashboard so both feel like one product.

- Keep the aqua gradient, glass cards, deep teal signal card and color values in `apps/mobile/src/theme.ts`. Use the same status words, colors and icons as the dashboard.
- Alerts, buttons, inputs and dialogs are solid. Never put glass on glass.
- Load Be Vietnam Pro for text and Inter for numbers. The app uses the system font today.
- On the bare gradient use `#102A43` for text. The current grey `#486581` is too faint there, for example in the subtitle and footer. Use grey only on cards.
- Red means emergency and nothing else. Every status has words or an icon as well as color.
- Patient text is 20px or larger for body and 17px or larger for the rest, with 64px touch targets. Caregiver body text is 17px or larger, with 48px targets.
- Only the live signal moves. Stop it when reduced motion is on.
- Vietnamese first, English second, all in `i18n.ts`. New text needs both.

## Do not

- Call the signal EEG, "điện não" or a heart reading. The sensor measures bite force.
- Invent battery levels, scores, trends or vital signs.
- Change alert timing, routing, escalation or the 10-second cancel window.
- Redesign the dashboard. Its only change is sending the token to the socket.
- Remove "PEEP không thay thế số cấp cứu 115."

For judges, set `EXPO_PUBLIC_DEMO=1` to show a small "Dùng tài khoản demo" link and the "Nhai", "Nói" and simulated bite tools on the caregiver's patient page. With the flag off, none of these appear.

## Done means

1. Server tests cover: registration, duplicate phone, wrong password, a pairing code that is used, expired or replaced, a patient blocked from another patient on all five routes, a caregiver blocked from an unlinked patient and alert, and a socket refused without a staff token.
2. `pnpm typecheck`, `pnpm test`, the dashboard build and `pnpm --filter @peep/mobile export:web` all pass.
3. You ran this whole path in the app: register a caregiver, add a patient, pair a second browser tab as the patient, press GỌI CỨU, see it on the caregiver side and on the dashboard, answer it, and see the name appear on the patient's screen.
4. You looked at screenshots of every screen at 390 x 844 and 360 x 640, in Vietnamese, with long names and large text. Nothing overlaps or is cut off.
5. `README.md` and `DECISIONS.md` describe the new accounts, pairing and access rules.

Work in this order: server and tests, login screens, patient home, caregiver home, SmartBot, full check. Run the tests after each part.

At the end, tell me what works, what you could not test, and what is still simulated. Include that accounts are lost when the server restarts, until Postgres is connected.
