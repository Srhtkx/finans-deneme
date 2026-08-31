import type { Candle, Ticker } from "@portfolio/shared";
import { logProvider } from "../../logger.js";
import { withBackoff } from "../../lib/retry.js";
import { splitInternal, toInternalSymbol } from "../../lib/symbol.js";
import type { IMarketDataProvider } from "../types.js";

const REST = "https://api.gateio.ws/api/v4";

function pairOf(symbol: string) {
  const { base, quote } = splitInternal(symbol);
  return `${base}_${quote}`;
}

/** MEXC’te olmayan semboller (ör. XAUT) için yedek */
export class GateMarketProvider implements IMarketDataProvider {
  readonly id = "gate";
  readonly supportsWebsocket = true;

  async getTicker(symbol: string): Promise<Ticker> {
    const pair = pairOf(symbol);
    const internal = toInternalSymbol(symbol);
    return withBackoff(async () => {
      const res = await fetch(`${REST}/spot/tickers?currency_pair=${pair}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Gate ${res.status}`);
      const rows = (await res.json()) as Record<string, string>[];
      const row = rows[0];
      const last = Number(row?.last ?? 0);
      if (!(last > 0)) throw new Error(`Gate empty ${pair}`);
      logProvider("GateProvider", `ticker ${internal} ${last}`);
      return {
        symbol: internal,
        provider: this.id,
        bid: Number(row.highest_bid ?? last),
        ask: Number(row.lowest_ask ?? last),
        last,
        change24h: Number(row.change_percentage ?? 0),
        high24h: Number(row.high_24h ?? last),
        low24h: Number(row.low_24h ?? last),
        volume24h: Number(row.base_volume ?? 0),
        timestamp: Date.now(),
      };
    });
  }

  async getKlines(symbol: string, interval: string, limit = 200): Promise<Candle[]> {
    const pair = pairOf(symbol);
    const map: Record<string, string> = {
      "1m": "1m",
      "5m": "5m",
      "15m": "15m",
      "1h": "1h",
      "4h": "4h",
      "1d": "1d",
      "1w": "7d",
    };
    const iv = map[interval] ?? "1h";
    return withBackoff(async () => {
      const res = await fetch(
        `${REST}/spot/candlesticks?currency_pair=${pair}&interval=${iv}&limit=${Math.min(limit, 500)}`,
        { signal: AbortSignal.timeout(10_000) },
      );
      if (!res.ok) throw new Error(`Gate klines ${res.status}`);
      // Gate: [t, v, c, h, l, o, ...]
      const rows = (await res.json()) as string[][];
      return rows.map((r) => ({
        time: Number(r[0]),
        open: Number(r[5]),
        high: Number(r[3]),
        low: Number(r[4]),
        close: Number(r[2]),
        volume: Number(r[1]),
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
    const id = setInterval(() => void tick(), 10_000);
    logProvider("GateProvider", `poll stream ${uniq.length} symbols`);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }
}
