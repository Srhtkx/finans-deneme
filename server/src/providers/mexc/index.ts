import type { Candle, Ticker } from "@portfolio/shared";
import { logProvider } from "../../logger.js";
import { withBackoff } from "../../lib/retry.js";
import { toInternalSymbol, toProviderSymbol } from "../../lib/symbol.js";
import type { IMarketDataProvider } from "../types.js";

const REST = "https://api.mexc.com";

const INTERVAL_MAP: Record<string, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "60m",
  "4h": "4h",
  "1d": "1d",
  "1w": "1W",
};

async function mexcFetch(url: string): Promise<Response> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10_000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`MEXC ${res.status}: ${text.slice(0, 160)}`);
  }
  return res;
}

/** Binance engelli ağlarda yedek public fiyat kaynağı */
export class MexcMarketProvider implements IMarketDataProvider {
  readonly id = "mexc";
  readonly supportsWebsocket = true;

  async getTicker(symbol: string): Promise<Ticker> {
    const pair = toProviderSymbol(symbol, "mexc");
    const internal = toInternalSymbol(symbol);
    return withBackoff(async () => {
      const res = await mexcFetch(`${REST}/api/v3/ticker/24hr?symbol=${pair}`);
      const row = (await res.json()) as Record<string, string>;
      const last = Number(row.lastPrice ?? 0);
      if (!(last > 0)) throw new Error(`MEXC empty ticker ${pair}`);
      logProvider("MexcProvider", `ticker ${internal} ${last}`);
      return {
        symbol: internal,
        provider: this.id,
        bid: Number(row.bidPrice ?? last),
        ask: Number(row.askPrice ?? last),
        last,
        change24h: Number(row.priceChangePercent ?? 0) * (Math.abs(Number(row.priceChangePercent ?? 0)) < 1 ? 100 : 1),
        high24h: Number(row.highPrice ?? last),
        low24h: Number(row.lowPrice ?? last),
        volume24h: Number(row.volume ?? 0),
        timestamp: Number(row.closeTime ?? Date.now()),
      };
    });
  }

  async getKlines(symbol: string, interval: string, limit = 200): Promise<Candle[]> {
    const pair = toProviderSymbol(symbol, "mexc");
    const iv = INTERVAL_MAP[interval] ?? "60m";
    return withBackoff(async () => {
      const res = await mexcFetch(`${REST}/api/v3/klines?symbol=${pair}&interval=${iv}&limit=${Math.min(limit, 500)}`);
      const rows = (await res.json()) as (string | number)[][];
      return rows.map((r) => ({
        time: Math.floor(Number(r[0]) / 1000),
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      }));
    });
  }

  connectMarketStream(symbols: string[], onTicker: (ticker: Ticker) => void): () => void {
    let stopped = false;
    const uniq = [...new Set(symbols.map(toInternalSymbol))];
    const tick = async () => {
      if (stopped) return;
      for (const s of uniq) {
        if (stopped) break;
        try {
          onTicker(await this.getTicker(s));
        } catch {
          /* next */
        }
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 8_000);
    logProvider("MexcProvider", `poll stream ${uniq.length} symbols`);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }
}
