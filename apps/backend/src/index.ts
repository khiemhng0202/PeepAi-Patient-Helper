import { Server as SocketIOServer } from "socket.io";
import { AlertService, DEFAULT_CONFIG } from "./domain/alert-service.ts";
import type { AlertEvent, Hub } from "./domain/ports.ts";
import { InMemoryRepository, realClock, realScheduler } from "./adapters/memory.ts";
import { SocketHub } from "./adapters/socket-hub.ts";
import { LoggingNotifier } from "./adapters/notify.ts";
import { PushNotifier, vapidKeys } from "./adapters/push.ts";
import { modelFromEnv } from "./chat/chat.ts";
import { buildApp } from "./server.ts";
import { socketStaffAllowed } from "./auth.ts";
import { seed } from "./seed.ts";
import { playDemo } from "./demo.ts";

// Hub is set once Socket.IO is attached to the running server, so the service
// can be built before the HTTP server is listening.
class LateHub implements Hub {
  inner: Hub | null = null;
  broadcast(event: AlertEvent): void {
    this.inner?.broadcast(event);
  }
}

async function main(): Promise<void> {
  const port = Number(process.env.PORT ?? 4000);
  const secret = process.env.JWT_SECRET ?? "dev-secret";

  const demo = process.env.PEEP_DEMO === "1";
  const repo = new InMemoryRepository();
  seed(repo);
  // PEEP_VAPID_KEY keeps the same push identity across restarts; without it each run makes its own.
  const notifier = new PushNotifier({ repo, next: new LoggingNotifier(), keys: vapidKeys(process.env.PEEP_VAPID_KEY), contact: process.env.PEEP_PUSH_CONTACT });
  const hub = new LateHub();
  // Short timings in demo mode so escalation and the retract window are visible.
  const config = demo ? { ...DEFAULT_CONFIG, retractWindowMs: 6_000, escalationTimeoutMs: 8_000 } : { ...DEFAULT_CONFIG };
  // How long after "on my way" before everyone is alerted again (default 180 s, 120 s for a dangerous need).
  const arrival = Number(process.env.PEEP_ARRIVAL_SECONDS);
  if (arrival >= 5) Object.assign(config, { arrivalTimeoutMs: arrival * 1000, dangerArrivalMs: Math.min(config.dangerArrivalMs, Math.round((arrival * 2000) / 3)) });
  const service = new AlertService({ repo, notifier, hub, clock: realClock, scheduler: realScheduler, config });

  const chatModel = modelFromEnv(process.env);
  const app = await buildApp({ service, repo, secret, chatModel, push: notifier });
  await app.ready();

  const io = new SocketIOServer(app.server, { cors: { origin: true } });
  // Only authenticated staff may receive the live alert feed.
  io.use((socket, next) => {
    const token = (socket.handshake.auth as { token?: string } | undefined)?.token;
    return socketStaffAllowed(token, secret) ? next() : next(new Error("unauthorized"));
  });
  hub.inner = new SocketHub(io);

  await app.listen({ port, host: "0.0.0.0" });
  console.log(`PEEP backend on http://localhost:${port} (store: in-memory, ${repo.listPatients().length} demo patients)`);
  console.log(chatModel ? `Hỏi PEEP: model ${chatModel.name}, FAQ as fallback.` : "Hỏi PEEP: local FAQ only (no CHAT_* variables).");

  if (demo) {
    console.log("PEEP_DEMO=1 → playing the scripted demo timeline.");
    playDemo(service);
  }

  // Start with a few patients already calling, so their monitors show spikes.
  if (process.env.PEEP_SEED_ALERTS === "1") {
    for (const id of ["p-ward-215", "p-ward-204", "p-home-brux"]) service.onHelpDetected(id);
    console.log("PEEP_SEED_ALERTS=1 → 3 cases need help (spiked monitors).");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
