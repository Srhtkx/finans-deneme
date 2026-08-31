import type { Candle } from "@portfolio/shared";
import { STABLECOINS } from "@portfolio/shared";
import type { Position } from "@prisma/client";
import { prisma } from "../prisma.js";
import { resolvePositionBook } from "../lib/positionBook.js";
import { getKlinesWithFallback } from "./marketData.js";
import { markPosition, buildSummary, sumManualCashUsd } from "./portfolio.js";
import { positionValueUsd, usdToBase } from "./fx.js";
import { logger } from "../logger.js";

export type PerfPoint = { t: number; v: number };

function rangeToDays(range: string) {
  switch (range) {
    case "1D":
      return 1;
    case "1W":
      return 7;
    case "1M":
      return 30;
    case "3M":
      return 90;
    case "6M":
      return 180;
    case "1Y":
      return 365;
    default:
      return 3650;
  }
}

function candlePlan(range: string): { interval: string; limit: number; bucketMs: number } {
  switch (range) {
    case "1D":
      return { interval: "1h", limit: 48, bucketMs: 3_600_000 };
    case "1W":
      return { interval: "4h", limit: 64, bucketMs: 14_400_000 };
    case "1M":
      return { interval: "1d", limit: 45, bucketMs: 86_400_000 };
    case "3M":
      return { interval: "1d", limit: 120, bucketMs: 86_400_000 };
    case "6M":
      return { interval: "1d", limit: 200, bucketMs: 86_400_000 };
    case "1Y":
      return { interval: "1d", limit: 400, bucketMs: 86_400_000 };
    default:
      return { interval: "1d", limit: 500, bucketMs: 86_400_000 };
  }
}

function bucketOf(ms: number, bucketMs: number) {
  return Math.floor(ms / bucketMs) * bucketMs;
}

async function candlesForPosition(p: Position, interval: string, limit: number): Promise<Candle[]> {
  if (STABLECOINS.has(p.asset)) {
    const now = Date.now();
    const step = interval === "1h" ? 3_600_000 : interval === "4h" ? 14_400_000 : 86_400_000;
    const out: Candle[] = [];
    for (let i = limit; i >= 0; i--) {
      const t = Math.floor((now - i * step) / 1000);
      out.push({ time: t, open: 1, high: 1, low: 1, close: 1, volume: 0 });
    }
    return out;
  }
  const preferred = resolvePositionBook(p.provider, p.symbol).market ?? p.provider;
  try {
    return await getKlinesWithFallback(p.symbol, interval, limit, preferred);
  } catch (err) {
    logger.warn({ symbol: p.symbol, err: (err as Error).message }, "performance candles failed");
    return [];
  }
}

/** Reconstruct mark-to-market portfolio value from current holdings + market history. */
export async function buildPerformanceSeries(userId: string, range: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { portfolios: { include: { positions: true } } },
  });
  const portfolio = user.portfolios.find((p) => p.isDefault) ?? user.portfolios[0];
  const open = (portfolio?.positions ?? []).filter((p) => !p.closedAt);
  const currency = user.baseCurrency;
  const days = rangeToDays(range);
  const since = Date.now() - days * 86_400_000;
  const { interval, limit, bucketMs } = candlePlan(range);

  const marked = open.map(markPosition);
  const summary = await buildSummary(userId, marked);
  const nowPoint: PerfPoint = { t: Date.now(), v: summary.totalValue };
  const manualCashUsd = await sumManualCashUsd(userId);

  if (!open.length && manualCashUsd <= 0) {
    return emptyResult(range, nowPoint);
  }

  if (!open.length) {
    const v = usdToBase(manualCashUsd, currency);
    return {
      range,
      series: [{ t: since, v }, nowPoint],
      change: nowPoint.v - v,
      changePct: v ? ((nowPoint.v - v) / v) * 100 : 0,
      startValue: v,
      endValue: nowPoint.v,
      source: "cash" as const,
    };
  }

  const histories = await Promise.all(
    open.map(async (p) => {
      const candles = await candlesForPosition(p, interval, limit);
      const byBucket = new Map<number, number>();
      for (const c of candles) {
        const ms = c.time * 1000;
        if (ms < since - bucketMs) continue;
        byBucket.set(bucketOf(ms, bucketMs), c.close);
      }
      return {
        position: p,
        byBucket,
        ordered: [...byBucket.keys()].sort((a, b) => a - b),
        last: p.currentPrice || p.averageEntryPrice,
      };
    }),
  );

  const times = new Set<number>();
  for (const h of histories) {
    for (const t of h.byBucket.keys()) {
      if (t >= bucketOf(since, bucketMs)) times.add(t);
    }
  }
  const ordered = [...times].sort((a, b) => a - b);
  if (!ordered.length) return emptyResult(range, nowPoint);

  const series: PerfPoint[] = [];
  for (const t of ordered) {
    let usd = 0;
    for (const h of histories) {
      let px: number | undefined = h.byBucket.get(t);
      if (px == null) {
        for (let i = h.ordered.length - 1; i >= 0; i--) {
          const k = h.ordered[i]!;
          if (k <= t) {
            px = h.byBucket.get(k);
            break;
          }
        }
      }
      px = px ?? h.last;
      if (STABLECOINS.has(h.position.asset)) usd += h.position.quantity;
      else usd += positionValueUsd(h.position.quantity, px, h.position.quoteAsset);
    }
    usd += manualCashUsd;
    series.push({ t, v: usdToBase(usd, currency) });
  }

  if (!series.length) return emptyResult(range, nowPoint);
  series.push(nowPoint);

  const startValue = series[0]?.v ?? nowPoint.v;
  const endValue = nowPoint.v;
  const change = endValue - startValue;
  const changePct = startValue ? (change / startValue) * 100 : 0;

  return {
    range,
    series,
    change,
    changePct,
    startValue,
    endValue,
    source: "positions" as const,
  };
}

function emptyResult(range: string, nowPoint: PerfPoint) {
  return {
    range,
    series: [nowPoint],
    change: 0,
    changePct: 0,
    startValue: nowPoint.v,
    endValue: nowPoint.v,
    source: "live" as const,
  };
}

/** Istanbul takvim günü başlangıcı (günlük getiri için) */
export function startOfIstanbulDayMs(now = Date.now()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const day = fmt.format(new Date(now)); // YYYY-MM-DD
  return Date.parse(`${day}T00:00:00+03:00`);
}

/** Remove demo sine-wave snapshots planted by seed. */
export async function purgeSeedSnapshots() {
  const deleted = await prisma.portfolioSnapshot.deleteMany({
    where: { invested: 4_001_100 },
  });
  return deleted.count;
}
