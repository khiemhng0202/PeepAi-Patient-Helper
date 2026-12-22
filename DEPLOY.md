# Deploy

Three pieces, three hosts. The backend is stateful (Socket.IO + in-memory store),
so it runs as a container; the two frontends are static and go on Vercel.

> The store is in memory: **accounts, pairings and alerts reset on every backend
> restart or deploy**, until Postgres (M2) is connected.

## 1. Backend → Render (Docker)

`apps/backend/Dockerfile` runs the Fastify + Socket.IO server (it runs TypeScript
directly, no build step). `render.yaml` is a Blueprint.

- Render → **New → Blueprint** → pick this repo (reads `render.yaml`), **or**
  New → Web Service → Docker, Dockerfile path `apps/backend/Dockerfile`, context `.`.
- Env: `JWT_SECRET` (Render can generate it). `PORT` is injected automatically.
  Add `LLM_API_KEY` only if you wire the dashboard assistant.
- Health check: `/health`. Note the deployed URL, e.g. `https://peep-backend.onrender.com`.

## 2. Dashboard (desktop) → Vercel

Root `vercel.json` builds only the dashboard (`pnpm --filter @peep/dashboard build`
→ `apps/dashboard/dist`).

- Vercel → **Add New → Project** → import this repo. It picks up `vercel.json`.
- Env: `VITE_API_URL` = the Render backend URL (step 1). CORS is open on the
  backend, and the live queue connects over Socket.IO to that URL.

## 3. Mobile → its own repo

The app was extracted to a standalone Expo repo (`../PeepAi-Mobile`): shared types
are vendored in `vendor/peep-types`, so it installs, typechecks and bundles on its
own. Push it to a new GitHub repo, then:

- **Native:** EAS (`eas build`) or `expo start` for dev.
- **Web:** `pnpm export:web` → `dist`, host on Vercel (framework: other,
  output `dist`).
- Env: `EXPO_PUBLIC_API_URL` = the Render backend URL. `EXPO_PUBLIC_DEMO=1` adds a
  "Dùng tài khoản demo" link.
