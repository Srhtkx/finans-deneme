import { prisma } from "../prisma.js";

export async function recordManualTrade(input: {
  userId: string;
  portfolioId: string;
  provider: string;
  asset: string;
  symbol: string;
  type: "BUY" | "SELL";
  quantity: number;
  price: number;
  fee?: number;
  feeAsset?: string;
  raw?: string;
  executedAt?: Date;
}) {
  if (!(input.quantity > 0) || !(input.price >= 0)) return;
  await prisma.transaction.create({
    data: {
      userId: input.userId,
      portfolioId: input.portfolioId,
      provider: input.provider,
      externalId: `manual-${input.provider}-${input.symbol}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      asset: input.asset,
      symbol: input.symbol,
      type: input.type,
      side: input.type,
      quantity: input.quantity,
      price: input.price,
      fee: input.fee ?? 0,
      feeAsset: input.feeAsset ?? null,
      total: input.quantity * input.price,
      raw: input.raw ?? null,
      executedAt: input.executedAt ?? new Date(),
    },
  });
}

/** Open manual positions that never produced a fill (added before trades were logged). */
export async function backfillMissingTrades(userId: string) {
  const positions = await prisma.position.findMany({
    where: { closedAt: null, isManual: true, portfolio: { userId } },
  });
  const existing = await prisma.transaction.findMany({
    where: { userId },
    select: { provider: true, symbol: true },
  });
  const seen = new Set(existing.map((t) => `${t.provider}|${t.symbol}`));
  for (const p of positions) {
    const key = `${p.provider}|${p.symbol}`;
    if (seen.has(key) || p.quantity <= 0) continue;
    await recordManualTrade({
      userId,
      portfolioId: p.portfolioId,
      provider: p.provider,
      asset: p.asset,
      symbol: p.symbol,
      type: p.side === "SHORT" ? "SELL" : "BUY",
      quantity: p.quantity,
      price: p.averageEntryPrice,
      executedAt: p.openedAt,
    });
    seen.add(key);
  }
}
