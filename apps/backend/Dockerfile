# PEEP backend container for Render (Fastify + Socket.IO, in-memory store).
# The backend runs TypeScript directly via Node's native type stripping, so
# there is no build step. Build from the REPO ROOT so the workspace is visible:
#   docker build -f apps/backend/Dockerfile -t peep-backend .
FROM node:24-slim
RUN corepack enable
WORKDIR /app

# Install only the backend's dependency tree, using the workspace manifests
# first so this layer caches until a package.json changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages/types/package.json ./packages/types/
COPY packages/core/package.json ./packages/core/
COPY apps/backend/package.json ./apps/backend/
COPY apps/dashboard/package.json ./apps/dashboard/
COPY apps/mobile/package.json ./apps/mobile/
RUN pnpm install --frozen-lockfile --prod --filter @peep/backend...

# Sources for the backend and the two workspace packages it imports.
COPY packages ./packages
COPY apps/backend ./apps/backend

ENV NODE_ENV=production
# Render injects PORT; the app reads process.env.PORT and binds 0.0.0.0.
ENV PORT=4000
EXPOSE 4000
CMD ["pnpm", "--filter", "@peep/backend", "start"]
