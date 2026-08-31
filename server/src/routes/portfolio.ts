import type { FastifyInstance } from "fastify";
import { prisma } from "../prisma.js";
import { buildAllocations, buildRisk, buildSummary, listCashBalances, markPosition } from "../services/portfolio.js";
import { buildPerformanceSeries } from "../services/performance.js";
import { computeDailyReturnsFast } from "../services/dailyReturns.js";
import { usdToBase, usdBasisReturn } from "../services/fx.js";

export async function portfolioRoutes(app: FastifyInstance) {
  app.get("/api/portfolio", { preHandler: [app.authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user.sub },
      include: {
        portfolios: { include: { positions: true } },
        connections: true,
      },
    });
    const portfolio = user.portfolios.find((p) => p.isDefault) ?? user.portfolios[0];
    const positions = (portfolio?.positions ?? []).filter((p) => !p.closedAt).map(markPosition);
    const cashBalances = await listCashBalances(user.id, user.baseCurrency);
    const summary = await buildSummary(user.id, positions);
    const allocations = buildAllocations(positions, user.baseCurrency, cashBalances);
    const risk = buildRisk(positions, user.baseCurrency);
    const statuses = await prisma.providerStatus.findMany();
    const serialized = positions.map((p) => serializePosition(p, user.baseCurrency));

    return {
      summary,
      positions: serialized,
      cashBalances,
      allocations,
      risk,
      connections: user.connections.map((c) => ({
        id: c.id,
        provider: c.provider,
        status: c.status,
        lastSuccessAt: c.lastSuccessAt,
        lastError: c.lastError,
      })),
      providerStatus: statuses,
    };
  });

  /** Günlük getiri — ayrı endpoint, cache'li; dashboard'u bloklamaz */
  app.get("/api/portfolio/daily", { preHandler: [app.authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user.sub },
      include: { portfolios: { include: { positions: true } } },
    });
    const portfolio = user.portfolios.find((p) => p.isDefault) ?? user.portfolios[0];
    const positions = (portfolio?.positions ?? []).filter((p) => !p.closedAt).map(markPosition);
    const summary = await buildSummary(user.id, positions);
    const serialized = positions.map((p) => serializePosition(p, user.baseCurrency));
    const daily = await computeDailyReturnsFast(user.id, positions, serialized, summary.totalValue);
    return {
      todayPnl: daily.todayPnl,
      dailyChangePct: daily.dailyChangePct,
      dayStartValue: daily.dayStartValue,
      positions: daily.positions.map((p) => ({
        id: p.id,
        dayChangePct: p.dayChangePct,
        dayPnlBase: p.dayPnlBase,
      })),
    };
  });

  app.get("/api/portfolio/performance", { preHandler: [app.authenticate] }, async (req) => {
    const q = req.query as { range?: string };
    const range = q.range ?? "1M";
    return buildPerformanceSeries(req.user.sub, range);
  });
}

export function serializePosition(p: {
  id: string;
  provider: string;
  symbol: string;
  asset: string;
  quoteAsset: string;
  positionType: string;
  side: string;
  quantity: number;
  averageEntryPrice: number;
  currentPrice: number;
  investedAmount: number;
  currentValue: number;
  unrealizedPnl: number;
  realizedPnl: number;
  pnlPercent: number;
  leverage: number;
  liquidationPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  isManual: boolean;
  entryFxTry?: number | null;
  openedAt: Date;
  updatedAt: Date;
}, currency: string) {
  const usd = usdBasisReturn({
    quantity: p.quantity,
    averageEntry: p.averageEntryPrice,
    currentPrice: p.currentPrice,
    quoteAsset: p.quoteAsset,
    side: p.side,
    entryFxTry: p.entryFxTry,
  });
  const long = p.side !== "SHORT";
  let investedBase: number;
  let valueBase: number;
  let pnlBase: number;
  if (currency === "TRY") {
    investedBase = usd.investedUsd * usd.entryFxTry;
    valueBase = usd.valueUsd * usd.fxTry;
    pnlBase = long ? valueBase - investedBase : investedBase - valueBase;
  } else {
    investedBase = usdToBase(p.investedAmount, currency);
    valueBase = usdToBase(p.currentValue, currency);
    pnlBase = usdToBase(p.unrealizedPnl, currency);
  }
  return {
    ...p,
    entryFxTry: usd.entryFxTry,
    fxTry: usd.fxTry,
    investedUsd: usd.investedUsd,
    valueUsd: usd.valueUsd,
    pnlUsd: usd.pnlUsd,
    pnlUsdPercent: usd.pnlUsdPercent,
    fxChangePct: usd.fxChangePct,
    valueBase,
    investedBase,
    pnlBase,
    realizedBase: usdToBase(p.realizedPnl, currency),
  };
}
