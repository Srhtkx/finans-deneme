import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { encryptSecret } from "../crypto/secrets.js";
import { prisma } from "../prisma.js";
import { registry } from "../providers/index.js";
import { config } from "../config.js";
import { maskApiKey } from "@portfolio/shared";
import { syncUser } from "../services/sync.js";

export async function connectionRoutes(app: FastifyInstance) {
  app.get("/api/connections", { preHandler: [app.authenticate] }, async (req) => {
    const rows = await prisma.exchangeConnection.findMany({ where: { userId: req.user.sub } });
    const statuses = await prisma.providerStatus.findMany();
    return {
      connections: rows.map(publicConn),
      providers: [
        { id: "binance", name: "Binance", needsPassphrase: false, connected: rows.some((r) => r.provider === "binance" && r.status === "connected") },
        { id: "okx", name: "OKX", needsPassphrase: true, connected: rows.some((r) => r.provider === "okx" && r.status === "connected") },
        { id: "mexc", name: "MEXC (yedek fiyat)", needsPassphrase: false, connected: true, public: true },
        { id: "gate", name: "Gate.io (yedek fiyat)", needsPassphrase: false, connected: true, public: true },
        { id: "coingecko", name: "CoinGecko", needsPassphrase: false, connected: true, public: true },
        { id: "bist", name: "Borsa İstanbul", needsPassphrase: false, connected: true, public: true },
        { id: "tefas", name: "TEFAS Fonlar", needsPassphrase: false, connected: true, public: true },
      ],
      providerStatus: statuses,
      mockMode: config.mockMode,
    };
  });

  app.post("/api/connections/test", { preHandler: [app.authenticate] }, async (req, reply) => {
    const body = credSchema.parse(req.body);
    const account = registry.getAccount(body.provider);
    if (!account) return reply.code(400).send({ error: "Unknown provider" });
    const result = await account.testConnection({
      apiKey: body.apiKey,
      apiSecret: body.apiSecret,
      passphrase: body.passphrase,
    });
    return result;
  });

  app.post("/api/connections", { preHandler: [app.authenticate] }, async (req, reply) => {
    const body = credSchema.parse(req.body);
    const account = registry.getAccount(body.provider);
    if (!account) return reply.code(400).send({ error: "Unknown provider" });
    const test = await account.testConnection({
      apiKey: body.apiKey,
      apiSecret: body.apiSecret,
      passphrase: body.passphrase,
    });
    if (!test.ok && !config.mockMode) return reply.code(400).send({ error: test.message });
    const conn = await prisma.exchangeConnection.upsert({
      where: {
        userId_provider_label: {
          userId: req.user.sub,
          provider: body.provider,
          label: body.label ?? body.provider,
        },
      },
      create: {
        userId: req.user.sub,
        provider: body.provider,
        label: body.label ?? body.provider,
        apiKeyEncrypted: encryptSecret(body.apiKey),
        apiSecretEncrypted: encryptSecret(body.apiSecret),
        passphraseEncrypted: body.passphrase ? encryptSecret(body.passphrase) : null,
        apiKeyMasked: maskApiKey(body.apiKey),
        permissions: "READ_ONLY",
        status: test.ok ? "connected" : "error",
        lastError: test.ok ? null : test.message,
        lastSuccessAt: test.ok ? new Date() : null,
      },
      update: {
        apiKeyEncrypted: encryptSecret(body.apiKey),
        apiSecretEncrypted: encryptSecret(body.apiSecret),
        passphraseEncrypted: body.passphrase ? encryptSecret(body.passphrase) : null,
        apiKeyMasked: maskApiKey(body.apiKey),
        status: test.ok ? "connected" : "error",
        lastError: test.ok ? null : test.message,
      },
    });
    if (test.ok) await syncUser(req.user.sub);
    return publicConn(conn);
  });

  app.post("/api/connections/:id/sync", { preHandler: [app.authenticate] }, async (req) => {
    await syncUser(req.user.sub);
    return { ok: true };
  });

  app.delete("/api/connections/:id", { preHandler: [app.authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    await prisma.exchangeConnection.deleteMany({ where: { id, userId: req.user.sub } });
    return { ok: true };
  });
}

const credSchema = z.object({
  provider: z.string(),
  label: z.string().optional(),
  apiKey: z.string().min(4),
  apiSecret: z.string().min(4),
  passphrase: z.string().optional(),
});

function publicConn(c: {
  id: string;
  provider: string;
  label: string;
  apiKeyMasked: string;
  permissions: string;
  status: string;
  lastSyncAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
}) {
  return {
    id: c.id,
    provider: c.provider,
    label: c.label,
    apiKeyMasked: c.apiKeyMasked,
    permissions: c.permissions,
    status: c.status,
    lastSyncAt: c.lastSyncAt,
    lastSuccessAt: c.lastSuccessAt,
    lastError: c.lastError,
  };
}
