import type { Position } from "@prisma/client";
import { STABLECOINS } from "@portfolio/shared";
import { resolvePositionBook } from "../lib/positionBook.js";
import { getKlinesWithFallback } from "./marketData.js";
import { logger } from "../logger.js";

type DailyRow = {
  id: string;
  dayChangePct: number | null;
  dayPnlBase: number | null;
};

type DailyBundle = {
  todayPnl: number;
  dailyChangePct: number;
  dayStartValue: number;
  byId: Map<string, { dayChangePct: number; dayPnlBase: number; prevClose: number }>;
  at: number;
};

const cache = new Map<string, DailyBundle>();
const PREV_CLOSE = new Map<string, { px: number; at: number }>();
const TTL_MS = 90_000;
const PREV_TTL_MS = 10 * 60_000;

/** Sembol başına dünkü kapanış (kısa TTL cache) */
async function prevCloseFor(p: Position): Promise<number | null> {
  if (STABLECOINS.has(p.asset)) return 1;
  const key = `${p.provider}:${p.symbol}`;
  const hit = PREV_CLOSE.get(key);
  if (hit && Date.now() - hit.at < PREV_TTL_MS) return hit.px;

  const preferred = resolvePositionBook(p.provider, p.symbol).market ?? p.provider;
  try {
    const candles = await getKlinesWithFallback(p.symbol, "1d", 5, preferred);
    let prev: number | null = null;
    if (candles.length >= 2) prev = candles[candles.length - 2]!.close;
    else if (candles.length === 1) prev = candles[0]!.open;
    if (prev && prev > 0) {
      PREV_CLOSE.set(key, { px: prev, at: Date.now() });
      return prev;
    }
  } catch (err) {
    logger.warn({ symbol: p.symbol, err: (err as Error).message }, "daily prevClose failed");
  }
  return hit?.px ?? null;
}

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return out;
}

/**
 * Hızlı günlük getiri: sadece 1d mum (sembol başına cache), buildPerformanceSeries yok.
 * Sonuç 90sn cache'lenir; valueBase güncel gelince PnL yeniden ölçeklenir.
 */
export async function computeDailyReturnsFast<
  T extends { id: string; side: string; currentPrice: number; valueBase: number; symbol: string; provider: string },
>(userId: string, positions: Position[], serialized: T[], totalValue: number) {
  const cached = cache.get(userId);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return applyDaily(serialized, cached, totalValue);
  }

  // Aynı sembolü bir kez çek
  const unique = new Map<string, Position>();
  for (const p of positions) {
    const k = `${p.provider}:${p.symbol}`;
    if (!unique.has(k)) unique.set(k, p);
  }
  const uniqueList = [...unique.entries()];
  const closes = await mapPool(uniqueList, 4, async ([, p]) => ({
    key: `${p.provider}:${p.symbol}`,
    prev: await prevCloseFor(p),
  }));
  const closeMap = new Map(closes.map((c) => [c.key, c.prev]));

  const byId = new Map<string, { dayChangePct: number; dayPnlBase: number; prevClose: number }>();
  let todayPnl = 0;
  for (const row of serialized) {
    const prev = closeMap.get(`${row.provider}:${row.symbol}`);
    if (!(prev && prev > 0)) continue;
    const long = row.side !== "SHORT";
    const pxNow = row.currentPrice || prev;
    const chg = ((pxNow - prev) / prev) * 100;
    const dayChangePct = long ? chg : -chg;
    const dayPnlBase = row.valueBase * (dayChangePct / 100);
    byId.set(row.id, { dayChangePct, dayPnlBase, prevClose: prev });
    todayPnl += dayPnlBase;
  }

  const dayStartValue = totalValue - todayPnl;
  const dailyChangePct = dayStartValue ? (todayPnl / dayStartValue) * 100 : 0;
  const bundle: DailyBundle = {
    todayPnl,
    dailyChangePct,
    dayStartValue,
    byId,
    at: Date.now(),
  };
  cache.set(userId, bundle);
  return applyDaily(serialized, bundle, totalValue);
}

function applyDaily<T extends { id: string; valueBase: number }>(
  serialized: T[],
  bundle: DailyBundle,
  totalValue: number,
) {
  const rows: (T & DailyRow)[] = serialized.map((row) => {
    const m = bundle.byId.get(row.id);
    if (!m) return { ...row, dayChangePct: null, dayPnlBase: null };
    // Güncel valueBase ile günlük ₺'yi ölçekle
    const dayPnlBase = row.valueBase * (m.dayChangePct / 100);
    return { ...row, dayChangePct: m.dayChangePct, dayPnlBase };
  });
  const todayPnl = rows.reduce((s, r) => s + (r.dayPnlBase ?? 0), 0);
  const dayStartValue = totalValue - todayPnl;
  const dailyChangePct = dayStartValue ? (todayPnl / dayStartValue) * 100 : 0;
  return {
    todayPnl,
    dailyChangePct,
    dayStartValue,
    positions: rows,
  };
}

export function invalidateDailyCache(userId?: string) {
  if (userId) cache.delete(userId);
  else cache.clear();
}
