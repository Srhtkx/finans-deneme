import { STABLECOINS, type BaseCurrency } from "@portfolio/shared";
import { logger } from "../logger.js";
import { registry } from "../providers/index.js";
import { CoinGeckoMarketProvider } from "../providers/coingecko/index.js";
import { getTickerWithFallback } from "./marketData.js";
import { priceCache } from "./priceCache.js";

interface FxTable {
  USD: number;
  TRY: number;
  EUR: number;
  GBP: number;
  updatedAt: number;
}

let cache: FxTable = { USD: 1, TRY: 41.2, EUR: 0.86, GBP: 0.74, updatedAt: 0 };

export async function refreshFxRates(): Promise<FxTable> {
  try {
    const gecko = registry.getMarket("coingecko");
    if (gecko instanceof CoinGeckoMarketProvider) {
      const data = await gecko.getSimplePrices(["tether"], ["usd", "try", "eur", "gbp"]);
      const t = data.tether;
      if (t?.usd) {
        cache = {
          USD: t.usd,
          TRY: t.try ?? cache.TRY,
          EUR: t.eur ?? cache.EUR,
          GBP: t.gbp ?? cache.GBP,
          updatedAt: Date.now(),
        };
        const { upsertProviderStatus } = await import("./marketData.js");
        await upsertProviderStatus("coingecko", "ok", "fx rates");
        return cache;
      }
    }
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "coingecko fx fallback");
  }
  try {
    const tryTicker = await getTickerWithFallback("USDT/TRY", "mexc");
    if (tryTicker?.last > 0 && tryTicker.provider !== "mock") {
      cache = { ...cache, TRY: tryTicker.last, USD: 1, updatedAt: Date.now() };
      return cache;
    }
  } catch {
    /* keep going */
  }
  // Binance/CoinGecko erişilemezse açık FX API
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) {
      const data = (await res.json()) as { rates?: Record<string, number> };
      const r = data.rates;
      if (r?.TRY) {
        cache = {
          USD: 1,
          TRY: r.TRY,
          EUR: r.EUR ?? cache.EUR,
          GBP: r.GBP ?? cache.GBP,
          updatedAt: Date.now(),
        };
        logger.info({ try: r.TRY }, "fx rates from open.er-api.com");
        return cache;
      }
    }
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "er-api fx fallback failed");
  }
  return cache;
}

export function getFx(): FxTable {
  return cache;
}

export function usdToBase(usd: number, base: BaseCurrency | string): number {
  const fx = getFx();
  switch (base) {
    case "TRY":
      return usd * fx.TRY;
    case "EUR":
      return usd * fx.EUR;
    case "GBP":
      return usd * fx.GBP;
    default:
      return usd * fx.USD;
  }
}

export function baseToUsd(amount: number, base: BaseCurrency | string): number {
  const fx = getFx();
  switch (base) {
    case "TRY":
      return fx.TRY ? amount / fx.TRY : amount;
    case "EUR":
      return fx.EUR ? amount / fx.EUR : amount;
    case "GBP":
      return fx.GBP ? amount / fx.GBP : amount;
    default:
      return amount;
  }
}

export function quoteToUsd(amount: number, quote: string): number {
  if (STABLECOINS.has(quote) || quote === "USD") return amount;
  const ticker = priceCache.get(`${quote}/USDT`) ?? priceCache.get(`${quote}/USD`);
  if (ticker) return amount * ticker.last;
  if (quote === "TRY") return amount / getFx().TRY;
  if (quote === "EUR") return amount / (getFx().EUR || 1);
  if (quote === "GBP") return amount / (getFx().GBP || 1);
  return amount;
}

export function positionValueUsd(quantity: number, priceInQuote: number, quote: string): number {
  return quoteToUsd(quantity * priceInQuote, quote);
}

/** Alım kuru ile USD maliyet / güncel kur ile USD değer → dolar bazlı getiri */
export function usdBasisReturn(params: {
  quantity: number;
  averageEntry: number;
  currentPrice: number;
  quoteAsset: string;
  side: string;
  entryFxTry?: number | null;
}) {
  const fxNow = getFx().TRY || 1;
  const entryFx = params.entryFxTry && params.entryFxTry > 0 ? params.entryFxTry : fxNow;
  const quote = params.quoteAsset.toUpperCase();
  const entryNotional = params.quantity * params.averageEntry;
  const markNotional = params.quantity * params.currentPrice;

  let investedUsd: number;
  let valueUsd: number;
  if (STABLECOINS.has(quote) || quote === "USD") {
    investedUsd = entryNotional;
    valueUsd = markNotional;
  } else if (quote === "TRY") {
    investedUsd = entryNotional / entryFx;
    valueUsd = markNotional / fxNow;
  } else {
    investedUsd = quoteToUsd(entryNotional, quote);
    valueUsd = quoteToUsd(markNotional, quote);
  }

  const long = params.side !== "SHORT";
  const pnlUsd = long ? valueUsd - investedUsd : investedUsd - valueUsd;
  const pnlUsdPercent = investedUsd ? (pnlUsd / investedUsd) * 100 : 0;
  const fxChangePct = entryFx ? ((fxNow - entryFx) / entryFx) * 100 : 0;

  return {
    entryFxTry: entryFx,
    fxTry: fxNow,
    investedUsd,
    valueUsd,
    pnlUsd,
    pnlUsdPercent,
    fxChangePct,
  };
}
