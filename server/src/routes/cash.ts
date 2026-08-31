import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { baseToUsd, usdToBase } from "../services/fx.js";

export async function cashRoutes(app: FastifyInstance) {
  app.get("/api/cash", { preHandler: [app.authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
    const rows = await prisma.cashBalance.findMany({
      where: { userId: req.user.sub },
      orderBy: { provider: "asc" },
    });
    const balances = rows.map((r) => ({
      id: r.id,
      provider: r.provider,
      amount: r.amount,
      currency: r.currency,
      note: r.note,
      amountUsd: baseToUsd(r.amount, r.currency || user.baseCurrency),
      updatedAt: r.updatedAt,
    }));
    const total = balances.reduce((s, b) => s + b.amount, 0);
    return { balances, total, currency: user.baseCurrency };
  });

  app.put("/api/cash", { preHandler: [app.authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
    const body = z.object({
      provider: z.string().min(1).max(80),
      amount: z.number().min(0),
      note: z.string().max(200).optional().nullable(),
    }).parse(req.body);
    const provider = body.provider.trim();
    const row = await prisma.cashBalance.upsert({
      where: { userId_provider: { userId: req.user.sub, provider } },
      create: {
        userId: req.user.sub,
        provider,
        amount: body.amount,
        currency: user.baseCurrency,
        note: body.note ?? null,
      },
      update: {
        amount: body.amount,
        currency: user.baseCurrency,
        note: body.note === undefined ? undefined : body.note,
      },
    });
    return {
      ok: true,
      balance: {
        id: row.id,
        provider: row.provider,
        amount: row.amount,
        currency: row.currency,
        note: row.note,
        amountBase: usdToBase(baseToUsd(row.amount, row.currency), user.baseCurrency),
      },
    };
  });

  app.delete("/api/cash", { preHandler: [app.authenticate] }, async (req, reply) => {
    const q = z.object({ provider: z.string().min(1) }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "provider gerekli" });
    await prisma.cashBalance.deleteMany({
      where: { userId: req.user.sub, provider: q.data.provider },
    });
    return { ok: true };
  });
}
