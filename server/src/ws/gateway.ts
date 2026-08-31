import type { FastifyInstance } from "fastify";
import type { Ticker } from "@portfolio/shared";
import { priceCache } from "../services/priceCache.js";
import { logger } from "../logger.js";

type Client = { socket: { send: (data: string) => void; readyState: number }; userId?: string };

class ClientGateway {
  private clients = new Set<Client>();
  private lastBroadcast = 0;

  attach(app: FastifyInstance) {
    app.get("/ws", { websocket: true }, (socket, req) => {
      const client: Client = { socket };
      this.clients.add(client);
      socket.send(JSON.stringify({ type: "hello", payload: { status: "live", ts: Date.now() } }));
      socket.on("message", (raw: Buffer) => {
        try {
          const msg = JSON.parse(String(raw)) as { type?: string; token?: string };
          if (msg.type === "ping") socket.send(JSON.stringify({ type: "pong", payload: Date.now() }));
          if (msg.type === "auth" && msg.token) {
            try {
              const decoded = app.jwt.verify<{ sub: string }>(msg.token);
              client.userId = decoded.sub;
            } catch {
              socket.send(JSON.stringify({ type: "error", payload: "auth failed" }));
            }
          }
        } catch {
          /* ignore */
        }
      });
      socket.on("close", () => this.clients.delete(client));
    });

    priceCache.on("ticker", (ticker: Ticker) => {
      const now = Date.now();
      if (now - this.lastBroadcast < 80) return;
      this.lastBroadcast = now;
      this.broadcast("ticker", ticker);
    });
  }

  broadcast(type: string, payload: unknown) {
    const msg = JSON.stringify({ type, payload });
    for (const c of this.clients) {
      try {
        if (c.socket.readyState === 1) c.socket.send(msg);
      } catch (err) {
        logger.warn({ err: (err as Error).message }, "ws broadcast failed");
      }
    }
  }

  get clientCount() {
    return this.clients.size;
  }
}

export const clientGateway = new ClientGateway();
