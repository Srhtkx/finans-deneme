import type { Candle, Ticker } from "@portfolio/shared";
import { STABLECOINS } from "@portfolio/shared";
import { logProvider, logger } from "../logger.js";
import { prisma } from "../prisma.js";
import { splitInternal } from "../lib/symbol.js";
import { registry } from "../providers/index.js";
import { isBistSymbol, BIST_WATCHLIST } from "../providers/bist/symbols.js";
import { isTefasSymbol, TEFAS_WATCHLIST } from "../providers/tefas/symbols.js";
import { priceCache } from "./priceCache.js";
import { HttpError } from "../lib/retry.js";

export function isCryptoMarketSymbol(symbol: string) {
  if (isBistSymbol(symbol) || isTefasSymbol(symbol)) return false;
  const { base, quote } = splitInternal(symbol);
  if (!base || !quote) return false;
  if (base === quote) return false;
  if (["AAPL", "NVDA", "MSFT", "GOOG", "AMZN", "TSLA"].includes(base)) return false;
  return true;
}

export { isBistSymbol, BIST_WATCHLIST, isTefasSymbol, TEFAS_WATCHLIST };

function stableTicker(symbol: string): Ticker {
  return {
    symbol,
    provider: "internal",
    bid: 1,
    ask: 1,
    last: 1,
    change24h: 0,
    high24h: 1,
    low24h: 1,
    volume24h: 0,
    timestamp: Date.now(),
  };
}

export async function getTickerWithFallback(symbol: string, preferred?: string): Promise<Ticker> {
  const { base, quote } = splitInternal(symbol);
  if (base === quote || (STABLECOINS.has(base) && STABLECOINS.has(quote))) {
    const t = stableTicker(symbol);
    priceCache.set(t);
    return t;
  }

  if (isTefasSymbol(symbol)) {
    const cached = priceCache.get(symbol, "tefas") ?? priceCache.get(symbol);
    if (cached?.last) return cached;
  }

  const chain = isTefasSymbol(symbol)
    ? registry.fallbackChain("tefas").filter((p) => p.id === "tefas")
    : isBistSymbol(symbol)
    ? registry.fallbackChain("bist").filter((p) => p.id === "bist")
    : isCryptoMarketSymbol(symbol)
      ? (() => {
          const cryptoIds = new Set(["binance", "okx", "mexc", "gate", "coingecko", "mock"]);
          const chain = registry
            .fallbackChain(preferred)
            .filter((p) => cryptoIds.has(p.id));
          // Canlı API’ler düşünce MEXC / Gate / mock
          for (const id of ["mexc", "gate", "mock"] as const) {
            const p = registry.getMarket(id);
            if (p && !chain.some((x) => x.id === id)) chain.push(p);
          }
          return chain;
        })()
      : registry.fallbackChain("mock").filter((p) => p.id === "mock" || p.id === "coingecko");

  let lastError: unknown;
  for (const provider of chain) {
    try {
      const ticker = await provider.getTicker(symbol);
      if (preferred && provider.id !== preferred) ticker.fallbackFrom = preferred;
      priceCache.set(ticker);
      await upsertProviderStatus(provider.id, "ok", `ticker ${ticker.symbol}`);
      return ticker;
    } catch (err) {
      lastError = err;
      const status = (err as HttpError).status;
      const msg = (err as Error).message;
      const invalid = /invalid symbol|doesn't exist|no mapping/i.test(msg) || status === 400;
      if (!invalid) await upsertProviderStatus(provider.id, "error", msg);
      logger.warn({ provider: provider.id, err: msg }, "market data fallback");
    }
  }
  const cached = priceCache.get(symbol, preferred) ?? priceCache.get(symbol);
  if (cached) return cached;
  throw lastError ?? new Error(`No market data for ${symbol}`);
}

export async function getKlinesWithFallback(
  symbol: string,
  interval: string,
  limit: number,
  preferred?: string,
): Promise<Candle[]> {
  const chain = isTefasSymbol(symbol)
    ? registry.fallbackChain("tefas").filter((p) => p.id === "tefas")
    : isBistSymbol(symbol)
    ? registry.fallbackChain("bist").filter((p) => p.id === "bist")
    : isCryptoMarketSymbol(symbol)
      ? registry.fallbackChain(preferred)
      : registry.fallbackChain("mock");
  let lastError: unknown;
  for (const provider of chain) {
    try {
      return await provider.getKlines(symbol, interval, limit);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error(`No klines for ${symbol}`);
}

const streamStops: Array<() => void> = [];
let streamKey = "";

export function startMarketStreams(symbols: string[]) {
  const unique = [...new Set([...symbols, ...BIST_WATCHLIST, ...TEFAS_WATCHLIST])].sort();
  const key = unique.join("|");
  if (key === streamKey && streamStops.length) return;
  stopMarketStreams();
  streamKey = key;
  const crypto = unique.filter(isCryptoMarketSymbol);
  const bist = unique.filter(isBistSymbol);
  const tefas = unique.filter(isTefasSymbol);
  const extras = unique.filter((s) => !isCryptoMarketSymbol(s) && !isBistSymbol(s) && !isTefasSymbol(s));

  if (crypto.length) {
    for (const provider of registry.listMarket()) {
      if (!provider.connectMarketStream || !provider.supportsWebsocket) continue;
      if (provider.id === "mock" || provider.id === "bist" || provider.id === "tefas") continue;
      // Binance/OKX bu ağda TLS ile düşüyor; yine de dene. MEXC poll yedek.
      try {
        const stop = provider.connectMarketStream(crypto, (ticker) => {
          priceCache.set(ticker);
          void upsertProviderStatus(provider.id, "ok", `stream ${ticker.symbol}`);
        });
        streamStops.push(stop);
        logProvider("MarketData", `${provider.id} websocket/poll subscribed`);
      } catch (err) {
        logger.warn({ provider: provider.id, err: (err as Error).message }, "ws subscribe failed");
      }
    }
  }

  const bistProvider = registry.getMarket("bist");
  if (bistProvider?.connectMarketStream && bist.length) {
    streamStops.push(
      bistProvider.connectMarketStream(bist, (ticker) => {
        priceCache.set(ticker);
        void upsertProviderStatus("bist", "ok", `poll ${ticker.symbol}`);
      }),
    );
  }

  const tefasProvider = registry.getMarket("tefas");
  if (tefasProvider?.connectMarketStream && tefas.length) {
    streamStops.push(
      tefasProvider.connectMarketStream(tefas, (ticker) => {
        priceCache.set(ticker);
        void upsertProviderStatus("tefas", "ok", `poll ${ticker.symbol}`);
      }),
    );
  }

  const mock = registry.getMarket("mock");
  if (mock?.connectMarketStream && extras.length) {
    streamStops.push(mock.connectMarketStream(extras, (t) => priceCache.set(t)));
  }
}

export function stopMarketStreams() {
  streamKey = "";
  while (streamStops.length) {
    try {
      streamStops.pop()?.();
    } catch {
      /* ignore */
    }
  }
}

export async function upsertProviderStatus(provider: string, status: string, message?: string) {
  await prisma.providerStatus.upsert({
    where: { provider },
    create: {
      provider,
      status,
      lastMessage: message,
      lastSuccessAt: status === "ok" ? new Date() : undefined,
      lastError: status === "error" ? message : undefined,
      consecutiveFails: status === "error" ? 1 : 0,
    },
    update: {
      status,
      lastMessage: message,
      lastSuccessAt: status === "ok" ? new Date() : undefined,
      lastError: status === "error" ? message : undefined,
      consecutiveFails: status === "error" ? { increment: 1 } : 0,
    },
  });
}
