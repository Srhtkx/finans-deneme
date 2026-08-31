import type { Candle } from "@portfolio/shared";
import { STABLECOINS } from "@portfolio/shared";
import type { Position } from "@prisma/client";
import { prisma } from "../prisma.js";
import { resolvePositionBook } from "../lib/positionBook.js";
import { getKlinesWithFallback } from "./marketData.js";
import { markPosition, buildSummary, sumManualCashUsd } from "./portfolio.js";
import { positionValueUsd, usdToBase, usdBasisReturn } from "./fx.js";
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

/** Grafik, seçilen aralık ile ilk pozisyon açılışının ilerisinden başlar. */
export function clipPerformanceStart(rangeStartMs: number, openedAts: number[]): number {
  if (!openedAts.length) return rangeStartMs;
  return Math.max(rangeStartMs, Math.min(...openedAts));
}

/** Kova, pozisyon açılmadan önce bitiyorsa o anda henüz elde yok. */
export function holdingAt(openedAtMs: number, bucketStartMs: number, bucketMs: number): boolean {
  return openedAtMs <= bucketStartMs + bucketMs;
}

/** Pozisyonun grafikte ilk göründüğü kova (maliyet bu kovada yazılır). */
export function enterBucket(openedAtMs: number, startBucket: number, bucketMs: number): number {
  return Math.max(bucketOf(openedAtMs, bucketMs), startBucket);
}

/** Dashboard’daki “Yatırılan” ile aynı maliyet (TRY’de alım kuru kilitli). */
export function investedInBase(p: Position, currency: string): number {
  if (STABLECOINS.has(p.asset)) return usdToBase(p.quantity, currency);
  const u = usdBasisReturn({
    quantity: p.quantity,
    averageEntry: p.averageEntryPrice,
    currentPrice: p.currentPrice || p.averageEntryPrice,
    quoteAsset: p.quoteAsset,
    side: p.side,
    entryFxTry: p.entryFxTry,
  });
  if (currency === "TRY") return u.investedUsd * u.entryFxTry;
  return usdToBase(u.investedUsd, currency);
}

function markToMarketBase(p: Position, price: number, currency: string): number {
  if (STABLECOINS.has(p.asset)) return usdToBase(p.quantity, currency);
  return usdToBase(positionValueUsd(p.quantity, price, p.quoteAsset), currency);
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

/** Yatırılan tutardan başlayıp açık pozisyonların piyasa değeriyle devam eder. */
export async function buildPerformanceSeries(userId: string, range: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { portfolios: { include: { positions: true } } },
  });
  const portfolio = user.portfolios.find((p) => p.isDefault) ?? user.portfolios[0];
  const open = (portfolio?.positions ?? []).filter((p) => !p.closedAt);
  const currency = user.baseCurrency;
  const days = rangeToDays(range);
  const rangeStart = Date.now() - days * 86_400_000;
  const since = clipPerformanceStart(
    rangeStart,
    open.map((p) => p.openedAt.getTime()),
  );
  const { interval, limit, bucketMs } = candlePlan(range);

  const marked = open.map(markPosition);
  const summary = await buildSummary(userId, marked);
  const nowPoint: PerfPoint = { t: Date.now(), v: summary.totalValue };
  const manualCashUsd = await sumManualCashUsd(userId);
  const cashBase = usdToBase(manualCashUsd, currency);

  if (!open.length && manualCashUsd <= 0) {
    return emptyResult(range, nowPoint);
  }

  if (!open.length) {
    return {
      range,
      series: [{ t: since, v: cashBase }, nowPoint],
      change: nowPoint.v - cashBase,
      changePct: cashBase ? ((nowPoint.v - cashBase) / cashBase) * 100 : 0,
      startValue: cashBase,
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
        openedAtMs: p.openedAt.getTime(),
        cost: investedInBase(p, currency),
        byBucket,
        ordered: [...byBucket.keys()].sort((a, b) => a - b),
        last: p.currentPrice || p.averageEntryPrice,
      };
    }),
  );

  const startBucket = bucketOf(since, bucketMs);
  const costBasis = histories.reduce((s, h) => s + h.cost, 0) + cashBase;

  const times = new Set<number>();
  for (const h of histories) {
    const openedBucket = enterBucket(h.openedAtMs, startBucket, bucketMs);
    if (openedBucket > startBucket) times.add(openedBucket);
    for (const t of h.byBucket.keys()) {
      if (t > startBucket) times.add(t);
    }
  }
  const ordered = [...times].filter((t) => t > startBucket).sort((a, b) => a - b);

  const series: PerfPoint[] = [{ t: since, v: costBasis }];
  for (const t of ordered) {
    let v = cashBase;
    for (const h of histories) {
      if (!holdingAt(h.openedAtMs, t, bucketMs)) continue;
      const enter = enterBucket(h.openedAtMs, startBucket, bucketMs);
      if (t <= enter) {
        v += h.cost;
        continue;
      }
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
      v += markToMarketBase(h.position, px, currency);
    }
    series.push({ t, v });
  }

  series.push(nowPoint);

  const startValue = costBasis;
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
