import type { FastifyInstance } from "fastify";
import { prisma } from "../prisma.js";
import { backfillMissingTrades } from "../services/trades.js";

export async function transactionRoutes(app: FastifyInstance) {
  app.get("/api/transactions", { preHandler: [app.authenticate] }, async (req) => {
    const q = req.query as {
      provider?: string;
      asset?: string;
      type?: string;
      from?: string;
      to?: string;
    };
    await backfillMissingTrades(req.user.sub);
    const all = await prisma.transaction.findMany({
      where: { userId: req.user.sub },
      select: { provider: true },
    });
    const books = [...new Set(all.map((t) => t.provider))].sort((a, b) => a.localeCompare(b, "tr"));
    const rows = await prisma.transaction.findMany({
      where: {
        userId: req.user.sub,
        provider: q.provider || undefined,
        asset: q.asset ? { contains: q.asset } : undefined,
        type: q.type || undefined,
        executedAt: {
          gte: q.from ? new Date(q.from) : undefined,
          lte: q.to ? new Date(q.to) : undefined,
        },
      },
      orderBy: { executedAt: "desc" },
      take: 500,
    });
    return { transactions: rows, count: rows.length, books };
  });
}
