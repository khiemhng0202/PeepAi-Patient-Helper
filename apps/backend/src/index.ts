import { Server as SocketIOServer } from "socket.io";
import { AlertService, DEFAULT_CONFIG } from "./domain/alert-service.ts";
import type { AlertEvent, Hub } from "./domain/ports.ts";
import { InMemoryRepository, realClock, realScheduler } from "./adapters/memory.ts";
import { SocketHub } from "./adapters/socket-hub.ts";
import { LoggingNotifier } from "./adapters/notify.ts";
import { modelFromEnv } from "./chat/chat.ts";
import { buildApp } from "./server.ts";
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
  const notifier = new LoggingNotifier();
  const hub = new LateHub();
  // Short timings in demo mode so escalation and the retract window are visible.
  const config = demo ? { ...DEFAULT_CONFIG, retractWindowMs: 6_000, escalationTimeoutMs: 8_000 } : DEFAULT_CONFIG;
  const service = new AlertService({ repo, notifier, hub, clock: realClock, scheduler: realScheduler, config });

  const chatModel = modelFromEnv(process.env);
  const app = await buildApp({ service, repo, secret, chatModel });
  await app.ready();

  const io = new SocketIOServer(app.server, { cors: { origin: true } });
  hub.inner = new SocketHub(io);

  await app.listen({ port, host: "0.0.0.0" });
  console.log(`PEEP backend on http://localhost:${port} (store: in-memory, ${repo.listPatients().length} demo patients)`);
  console.log(chatModel ? `Hỏi PEEP: model ${chatModel.name}, FAQ as fallback.` : "Hỏi PEEP: local FAQ only (no CHAT_* variables).");

  if (demo) {
    console.log("PEEP_DEMO=1 → playing the scripted demo timeline.");
    playDemo(service);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
