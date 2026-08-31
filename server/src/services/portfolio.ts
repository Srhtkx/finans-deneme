import { STABLECOINS, type BaseCurrency } from "@portfolio/shared";
import type { Position } from "@prisma/client";
import { prisma } from "../prisma.js";
import { getFx, positionValueUsd, quoteToUsd, usdToBase, baseToUsd, usdBasisReturn } from "./fx.js";
import { pnlPercent, unrealizedPnl } from "./pnl.js";
import { priceCache } from "./priceCache.js";

export interface PortfolioSummary {
  currency: string;
  totalValue: number;
  invested: number;
  unrealizedPnl: number;
  realizedPnl: number;
  taxPaid: number;
  commissionPaid: number;
  pnlPercent: number;
  /** Dolar bazlı getiri (alım kuru ile maliyet) */
  usdReturnPct: number;
  usdPnl: number;
  fxTry: number;
  todayPnl: number;
  weekPnl: number;
  monthPnl: number;
  cash: number;
  openPositions: number;
  dailyChangePct: number;
  totalReturnPct: number;
  lastUpdated: number;
  fx: { USD: number; TRY: number; EUR: number; GBP: number };
}

export interface RiskReport {
  score: number;
  level: "LOW" | "MEDIUM" | "HIGH";
  largestPosition: { asset: string; value: number; pct: number } | null;
  concentrationPct: number;
  longExposure: number;
  shortExposure: number;
  netExposure: number;
  stablecoinPct: number;
  leverage: number;
  openPositions: number;
  bestPnl: number;
  worstPnl: number;
  dailyMaxLoss: number;
  explanation: string;
  factors: { id: string; label: string; points: number; max: number; detail: string }[];
}

function toBase(usd: number, currency: string) {
  return usdToBase(usd, currency as BaseCurrency);
}

export function markPosition(p: Position): Position {
  const ticker = priceCache.get(p.symbol, p.provider) ?? priceCache.get(p.symbol);
  const current = ticker?.last || p.currentPrice || p.averageEntryPrice;
  const investedUsd = positionValueUsd(p.quantity, p.averageEntryPrice, p.quoteAsset);
  const valueUsd = positionValueUsd(p.quantity, current, p.quoteAsset);
  const uPnlQuote = unrealizedPnl({
    quantity: p.quantity,
    averageEntry: p.averageEntryPrice,
    currentPrice: current,
    side: p.side as "LONG" | "SHORT",
  });
  const uPnlUsd = quoteToUsd(uPnlQuote, p.quoteAsset);
  return {
    ...p,
    currentPrice: current,
    investedAmount: investedUsd,
    currentValue: valueUsd,
    unrealizedPnl: uPnlUsd,
    pnlPercent: pnlPercent(uPnlUsd, investedUsd),
  };
}

export async function sumManualCashUsd(userId: string) {
  const rows = await prisma.cashBalance.findMany({ where: { userId } });
  return rows.reduce((s, r) => s + baseToUsd(r.amount, r.currency || "TRY"), 0);
}

export async function listCashBalances(userId: string, currency: string) {
  const rows = await prisma.cashBalance.findMany({
    where: { userId },
    orderBy: { provider: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    amount: r.amount,
    currency: r.currency,
    note: r.note,
    amountBase: usdToBase(baseToUsd(r.amount, r.currency || currency), currency),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function buildSummary(userId: string, positions: Position[]): Promise<PortfolioSummary> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const marked = positions.map(markPosition);
  const currency = user.baseCurrency;
  const manualCashUsd = await sumManualCashUsd(userId);
  const positionsUsd = marked.reduce((s, p) => s + (STABLECOINS.has(p.asset) ? p.quantity : p.currentValue), 0);
  const totalUsd = positionsUsd + manualCashUsd;
  const investedUsd = marked.reduce((s, p) => s + (STABLECOINS.has(p.asset) ? p.quantity : p.investedAmount), 0);
  const uPnlUsd = marked.reduce((s, p) => s + (STABLECOINS.has(p.asset) ? 0 : p.unrealizedPnl), 0);
  const closed = await prisma.position.findMany({
    where: { portfolio: { userId }, closedAt: { not: null } },
    select: { realizedPnl: true, commission: true, tax: true },
  });
  const rPnlUsd =
    marked.reduce((s, p) => s + (p.realizedPnl || 0), 0) +
    closed.reduce((s, p) => s + (p.realizedPnl || 0), 0);
  const taxUsd =
    marked.reduce((s, p) => s + (p.tax || 0), 0) +
    closed.reduce((s, p) => s + (p.tax || 0), 0);
  const commissionUsd =
    marked.reduce((s, p) => s + (p.commission || 0), 0) +
    closed.reduce((s, p) => s + (p.commission || 0), 0);
  const stableUsd = marked
    .filter((p) => STABLECOINS.has(p.asset))
    .reduce((s, p) => s + p.quantity, 0);
  const cashUsd = stableUsd + manualCashUsd;

  const now = new Date();
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);
  const snaps = await prisma.portfolioSnapshot.findMany({
    where: { userId, timestamp: { gte: monthAgo } },
    orderBy: { timestamp: "asc" },
  });
  const nearest = (t: Date) => {
    const found = [...snaps].reverse().find((s) => s.timestamp <= t);
    return found?.totalValue;
  };
  const total = toBase(totalUsd, currency);
  const todayBase = nearest(dayAgo);
  const weekBase = nearest(weekAgo);
  const monthBase = nearest(monthAgo);
  const todayPnl = todayBase != null ? total - todayBase : 0;
  const weekPnl = weekBase != null ? total - weekBase : 0;
  const monthPnl = monthBase != null ? total - monthBase : 0;

  let usdInvested = 0;
  let usdPnlTotal = 0;
  let investedBaseSum = 0;
  let uPnlBaseSum = 0;
  for (const p of marked) {
    if (STABLECOINS.has(p.asset)) continue;
    const u = usdBasisReturn({
      quantity: p.quantity,
      averageEntry: p.averageEntryPrice,
      currentPrice: p.currentPrice,
      quoteAsset: p.quoteAsset,
      side: p.side,
      entryFxTry: p.entryFxTry,
    });
    usdInvested += u.investedUsd;
    usdPnlTotal += u.pnlUsd;
    if (currency === "TRY") {
      const inv = u.investedUsd * u.entryFxTry;
      const val = u.valueUsd * u.fxTry;
      const long = p.side !== "SHORT";
      investedBaseSum += inv;
      uPnlBaseSum += long ? val - inv : inv - val;
    } else {
      investedBaseSum += usdToBase(u.investedUsd, currency);
      uPnlBaseSum += usdToBase(u.pnlUsd, currency);
    }
  }

  return {
    currency,
    totalValue: total,
    invested: investedBaseSum,
    unrealizedPnl: uPnlBaseSum,
    realizedPnl: toBase(rPnlUsd, currency),
    taxPaid: toBase(taxUsd, currency),
    commissionPaid: toBase(commissionUsd, currency),
    pnlPercent: investedBaseSum ? (uPnlBaseSum / investedBaseSum) * 100 : 0,
    usdPnl: usdPnlTotal,
    usdReturnPct: usdInvested ? (usdPnlTotal / usdInvested) * 100 : 0,
    fxTry: getFx().TRY,
    todayPnl,
    weekPnl,
    monthPnl,
    cash: toBase(cashUsd, currency),
    openPositions: marked.filter((p) => !STABLECOINS.has(p.asset)).length,
    dailyChangePct: total ? (todayPnl / total) * 100 : 0,
    totalReturnPct: investedUsd ? ((totalUsd - investedUsd) / investedUsd) * 100 : 0,
    lastUpdated: Date.now(),
    fx: getFx(),
  };
}

export function buildAllocations(
  positions: Position[],
  currency: string,
  cashBalances: { provider: string; amountBase: number }[] = [],
) {
  const marked = positions.map(markPosition);
  const cashTotal = cashBalances.reduce((s, c) => s + c.amountBase, 0);
  const positionsTotal = marked.reduce((s, p) => s + toBase(STABLECOINS.has(p.asset) ? p.quantity : p.currentValue, currency), 0);
  const total = (positionsTotal + cashTotal) || 1;
  const byAsset = new Map<string, number>();
  const byExchange = new Map<string, number>();
  const byMarket = new Map<string, number>();
  for (const p of marked) {
    const value = toBase(STABLECOINS.has(p.asset) ? p.quantity : p.currentValue, currency);
    byAsset.set(p.asset, (byAsset.get(p.asset) ?? 0) + value);
    byExchange.set(p.provider, (byExchange.get(p.provider) ?? 0) + value);
    const market = marketBucket(p.provider, p.asset, p.quoteAsset);
    byMarket.set(market, (byMarket.get(market) ?? 0) + value);
  }
  if (cashTotal > 0) {
    byAsset.set("NAKİT", (byAsset.get("NAKİT") ?? 0) + cashTotal);
    byMarket.set("Nakit", (byMarket.get("Nakit") ?? 0) + cashTotal);
  }
  for (const c of cashBalances) {
    if (c.amountBase <= 0) continue;
    byExchange.set(c.provider, (byExchange.get(c.provider) ?? 0) + c.amountBase);
  }
  const toRows = (map: Map<string, number>) =>
    [...map.entries()]
      .map(([name, value]) => ({ name, value, pct: (value / total) * 100 }))
      .sort((a, b) => b.value - a.value);
  return { assets: toRows(byAsset), exchanges: toRows(byExchange), markets: toRows(byMarket), total };
}

function marketBucket(provider: string, asset: string, quote: string) {
  if (STABLECOINS.has(asset)) return "Nakit";
  const p = provider.toLowerCase();
  if (p === "bist") return "Hisse";
  if (p === "tefas") return "Fon";
  if (["binance", "okx", "coingecko"].includes(p)) return "Kripto";
  const q = (quote || "").toUpperCase();
  if (q === "TRY" && !["USDT", "USD", "BTC", "ETH"].includes(asset.toUpperCase())) {
    // manuel TRY kitapları — hisse/fon benzeri
    if (/^[A-Z]{3}$/.test(asset)) return "Fon";
    return "Hisse / TRY";
  }
  if (q === "USDT" || q === "USD" || q === "USDC" || q === "BTC") return "Kripto";
  return "Diğer";
}

export function buildRisk(positions: Position[], currency: string): RiskReport {
  const marked = positions.map(markPosition);
  const values = marked.map((p) => ({
    p,
    value: Math.abs(toBase(STABLECOINS.has(p.asset) ? p.quantity : p.currentValue, currency)),
    pnl: toBase(p.unrealizedPnl, currency),
  }));
  const total = values.reduce((s, v) => s + v.value, 0) || 1;
  const largest = [...values].sort((a, b) => b.value - a.value)[0];
  const longExposure = values
    .filter((v) => v.p.side === "LONG" && !STABLECOINS.has(v.p.asset))
    .reduce((s, v) => s + v.value, 0);
  const shortExposure = values
    .filter((v) => v.p.side === "SHORT")
    .reduce((s, v) => s + v.value, 0);
  const cash = values.filter((v) => STABLECOINS.has(v.p.asset)).reduce((s, v) => s + v.value, 0);
  const weightedLeverage =
    values.reduce((s, v) => s + v.value * (v.p.leverage || 1), 0) / total;
  const concentration = largest ? (largest.value / total) * 100 : 0;
  const stablePct = (cash / total) * 100;
  const worst = values.reduce((m, v) => Math.min(m, v.pnl), 0);
  const best = values.reduce((m, v) => Math.max(m, v.pnl), 0);

  const concPts = Math.min(40, concentration * 0.6);
  const levPts = Math.min(25, Math.max(0, (weightedLeverage - 1) * 12));
  const shortPts = Math.min(20, (shortExposure / total) * 40);
  const bufferPts = Math.max(0, 15 - stablePct * 0.3);
  const score = Math.round(Math.min(100, Math.max(0, concPts + levPts + shortPts + bufferPts)));
  const level = score >= 70 ? "HIGH" : score >= 40 ? "MEDIUM" : "LOW";

  const factors = [
    {
      id: "concentration",
      label: "Konsantrasyon",
      points: Math.round(concPts),
      max: 40,
      detail: largest
        ? `En büyük: ${largest.p.asset} (%${concentration.toFixed(1)})`
        : "Pozisyon yok",
    },
    {
      id: "leverage",
      label: "Kaldıraç",
      points: Math.round(levPts),
      max: 25,
      detail: `Ağırlıklı ${weightedLeverage.toFixed(2)}x`,
    },
    {
      id: "short",
      label: "Short maruziyet",
      points: Math.round(shortPts),
      max: 20,
      detail: `Short payı %${((shortExposure / total) * 100).toFixed(1)}`,
    },
    {
      id: "buffer",
      label: "Likidite tamponu",
      points: Math.round(bufferPts),
      max: 15,
      detail: `Stablecoin / nakit %${stablePct.toFixed(1)}`,
    },
  ];

  return {
    score,
    level,
    largestPosition: largest
      ? { asset: largest.p.asset, value: largest.value, pct: concentration }
      : null,
    concentrationPct: concentration,
    longExposure,
    shortExposure,
    netExposure: longExposure - shortExposure,
    stablecoinPct: stablePct,
    leverage: weightedLeverage,
    openPositions: marked.filter((p) => !STABLECOINS.has(p.asset)).length,
    bestPnl: best,
    worstPnl: worst,
    dailyMaxLoss: Math.min(0, worst),
    factors,
    explanation:
      "Risk skoru konsantrasyon, kaldıraç, short maruziyet ve stablecoin tamponundan hesaplanır. 0-39 düşük, 40-69 orta, 70+ yüksek.",
  };
}
