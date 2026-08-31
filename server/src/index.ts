import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import websocket from "@fastify/websocket";
import { ZodError } from "zod";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { prisma } from "./prisma.js";
import { registerProviders } from "./providers/index.js";
import { clientGateway } from "./ws/gateway.js";
import { authRoutes } from "./routes/auth.js";
import { connectionRoutes } from "./routes/connections.js";
import { portfolioRoutes } from "./routes/portfolio.js";
import { positionRoutes } from "./routes/positions.js";
import { transactionRoutes } from "./routes/transactions.js";
import { marketRoutes } from "./routes/markets.js";
import { alertRoutes } from "./routes/alerts.js";
import { healthRoutes, settingsRoutes } from "./routes/settings.js";
import { cashRoutes } from "./routes/cash.js";
import { refreshFxRates } from "./services/fx.js";
import { snapshotUser, syncUser } from "./services/sync.js";
import { evaluateAlerts } from "./services/alerts.js";
import { startMarketStreams, BIST_WATCHLIST, TEFAS_WATCHLIST } from "./services/marketData.js";
import { warmupTefasDirectory } from "./providers/tefas/client.js";
import { purgeSeedSnapshots } from "./services/performance.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    user: { sub: string; email: string };
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

import type { FastifyReply, FastifyRequest } from "fastify";

async function main() {
  registerProviders();

  const app = Fastify({ logger: false });
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: err.issues[0]?.message ?? "Invalid request" });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) {
      return reply.code(status).send({ error: err.message });
    }
    logger.error({ err: err.message }, "unhandled route error");
    return reply.code(500).send({ error: "Internal Server Error" });
  });
  await app.register(cors, { origin: config.appOrigin, credentials: true });
  await app.register(cookie);
  await app.register(jwt, { secret: config.jwtSecret, cookie: { cookieName: "token", signed: false } });
  await app.register(websocket);

  app.decorate("authenticate", async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Unauthorized" });
    }
  });

  await app.register(authRoutes);
  await app.register(connectionRoutes);
  await app.register(portfolioRoutes);
  await app.register(positionRoutes);
  await app.register(transactionRoutes);
  await app.register(marketRoutes);
  await app.register(alertRoutes);
  await app.register(settingsRoutes);
  await app.register(cashRoutes);
  await app.register(healthRoutes);

  clientGateway.attach(app);

  await app.listen({ port: config.port, host: config.host });
  logger.info(`[server] listening on ${config.host}:${config.port} mock=${config.mockMode}`);

  await refreshFxRates().catch((err) => logger.warn({ err: (err as Error).message }, "fx warmup failed"));
  startMarketStreams(["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", ...BIST_WATCHLIST, ...TEFAS_WATCHLIST]);
  void warmupTefasDirectory();
  const purged = await purgeSeedSnapshots().catch(() => 0);
  if (purged) logger.info(`[server] purged ${purged} demo portfolio snapshots`);

  const users = await prisma.user.findMany({ select: { id: true } });
  for (const u of users) {
    await syncUser(u.id).catch((err) => logger.warn({ err: (err as Error).message }, "initial sync failed"));
  }

  setInterval(() => {
    void refreshFxRates();
  }, 60_000);

  setInterval(() => {
    void (async () => {
      const all = await prisma.user.findMany({ select: { id: true } });
      for (const u of all) {
        await evaluateAlerts(u.id).catch(() => undefined);
      }
    })();
  }, 5_000);

  setInterval(() => {
    void (async () => {
      const all = await prisma.user.findMany({ select: { id: true } });
      for (const u of all) await snapshotUser(u.id).catch(() => undefined);
    })();
  }, 5 * 60_000);

  // Fiyat güncellemeleri zaten "ticker" WS ile gidiyor; her tick'te portfolio reload etme
}

main().catch((err) => {
  logger.error(err, "fatal");
  process.exit(1);
});
