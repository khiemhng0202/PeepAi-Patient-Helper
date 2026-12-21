import type { Server as SocketIOServer } from "socket.io";
import type { AlertEvent, Hub } from "../domain/ports.ts";

/**
 * Real-time fan-out to the hospital dashboard over Socket.IO. v1 broadcasts to
 * all connected dashboards; a room per hospital/ward is the next step.
 */
export class SocketHub implements Hub {
  private io: SocketIOServer;
  constructor(io: SocketIOServer) {
    this.io = io;
  }

  broadcast(event: AlertEvent): void {
    this.io.emit("alert", event);
  }
}
