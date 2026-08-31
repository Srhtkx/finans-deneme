import type { FastifyInstance } from "fastify";
import { getKlinesWithFallback, getTickerWithFallback } from "../services/marketData.js";
import { priceCache } from "../services/priceCache.js";
import { BIST_STOCKS, BIST_WATCHLIST, isBistSymbol } from "../providers/bist/symbols.js";
import { searchTefasFunds } from "../providers/tefas/client.js";
import { TEFAS_FUNDS, TEFAS_WATCHLIST, isTefasSymbol } from "../providers/tefas/symbols.js";

const DEFAULT_CRYPTO = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT", "DOGE/USDT"];

export async function marketRoutes(app: FastifyInstance) {
  app.get("/api/markets", { preHandler: [app.authenticate] }, async () => {
    const wanted = [...DEFAULT_CRYPTO, ...BIST_WATCHLIST, ...TEFAS_WATCHLIST];
    const tickers = [];
    for (const s of wanted) {
      const cached = priceCache.get(s);
      if (cached) {
        tickers.push(cached);
        continue;
      }
      try {
        const preferred = isTefasSymbol(s) ? "tefas" : isBistSymbol(s) ? "bist" : "binance";
        tickers.push(await getTickerWithFallback(s, preferred));
      } catch {
        /* skip */
      }
    }
    return { tickers };
  });

  app.get("/api/markets/bist/symbols", { preHandler: [app.authenticate] }, async () => {
    return {
      stocks: BIST_STOCKS.map((s) => ({
        ticker: s.ticker,
        name: s.name,
        symbol: `${s.ticker}/TRY`,
      })),
    };
  });

  app.get("/api/markets/tefas/funds", { preHandler: [app.authenticate] }, async (req) => {
    const q = String((req.query as { q?: string }).q ?? "");
    try {
      const funds = await searchTefasFunds(q, 40);
      return { funds };
    } catch {
      const needle = q.trim().toUpperCase();
      return {
        funds: TEFAS_FUNDS
          .filter((f) => !needle || f.code.includes(needle) || f.name.toUpperCase().includes(needle))
          .map((f) => ({ code: f.code, name: f.name, kind: "Yatırım Fonu", tefas: true })),
      };
    }
  });

  app.get("/api/markets/:symbol/ticker", { preHandler: [app.authenticate] }, async (req) => {
    const symbol = decodeURIComponent((req.params as { symbol: string }).symbol);
    const ticker = await getTickerWithFallback(symbol);
    return ticker;
  });

  app.get("/api/markets/:symbol/candles", { preHandler: [app.authenticate] }, async (req) => {
    const symbol = decodeURIComponent((req.params as { symbol: string }).symbol);
    const q = req.query as { interval?: string; limit?: string; provider?: string };
    const candles = await getKlinesWithFallback(
      symbol,
      q.interval ?? "1h",
      Number(q.limit ?? 300),
      q.provider,
    );
    return { candles };
  });
}
