import type { Candle, Ticker } from "@portfolio/shared";
import { logProvider } from "../../logger.js";
import { splitInternal, toInternalSymbol } from "../../lib/symbol.js";
import type { IMarketDataProvider } from "../types.js";
import { fetchIsBars, type IsBar } from "./isyatirim.js";
import { getSabahQuote, refreshSabahQuotes } from "./sabah.js";
import { isBistSymbol } from "./symbols.js";
import { tryYahooIntradayTicker, tryYahooKlines } from "./yahoo.js";

function internalOf(symbol: string): string {
  const internal = toInternalSymbol(symbol);
  return internal.includes("/") ? internal : `${splitInternal(internal).base}/TRY`;
}

const lastGood = new Map<string, Ticker>();
const barsMemo = new Map<string, { at: number; bars: IsBar[] }>();

async function barsFor(internal: string, lookback: number): Promise<IsBar[]> {
  const hit = barsMemo.get(internal);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.bars;
  try {
    const bars = await fetchIsBars(internal, lookback);
    barsMemo.set(internal, { at: Date.now(), bars });
    return bars;
  } catch {
    return hit?.bars ?? [];
  }
}

function fromBars(internal: string, bars: IsBar[]): Ticker | null {
  const lastBar = bars[bars.length - 1];
  if (!lastBar) return null;
  const prev = bars[bars.length - 2]?.close ?? lastBar.close;
  return {
    symbol: internal,
    provider: "bist",
    bid: lastBar.close,
    ask: lastBar.close,
    last: lastBar.close,
    change24h: prev ? ((lastBar.close - prev) / prev) * 100 : 0,
    high24h: lastBar.high,
    low24h: lastBar.low,
    volume24h: lastBar.volume,
    timestamp: lastBar.time,
  };
}

function overlay(base: Ticker, last: number, change24h: number, timestamp: number): Ticker {
  if (!(last > 0) || timestamp < base.timestamp) return base;
  return {
    ...base,
    bid: last,
    ask: last,
    last,
    change24h: change24h || base.change24h,
    timestamp,
  };
}

export class BistMarketProvider implements IMarketDataProvider {
  readonly id = "bist";
  readonly supportsWebsocket = false;

  async getTicker(symbol: string): Promise<Ticker> {
    if (!isBistSymbol(symbol)) throw new Error(`Not a BIST symbol: ${symbol}`);
    const internal = internalOf(symbol);
    const bars = await barsFor(internal, 14);
    let ticker = fromBars(internal, bars);

    const delayed = await getSabahQuote(internal);
    if (delayed) {
      if (!ticker) {
        ticker = {
          symbol: internal,
          provider: "bist",
          bid: delayed.last,
          ask: delayed.last,
          last: delayed.last,
          change24h: delayed.changePct,
          high24h: delayed.last,
          low24h: delayed.last,
          volume24h: 0,
          timestamp: delayed.timestamp,
        };
      } else {
        ticker = overlay(ticker, delayed.last, delayed.changePct, delayed.timestamp);
      }
    }

    if (!ticker) {
      const live = await tryYahooIntradayTicker(internal);
      if (live?.last) {
        ticker = {
          symbol: internal,
          provider: "bist",
          bid: live.last,
          ask: live.last,
          last: live.last,
          change24h: live.change24h,
          high24h: live.last,
          low24h: live.last,
          volume24h: 0,
          timestamp: live.timestamp,
        };
      }
    }

    if (!ticker) {
      const cached = lastGood.get(internal);
      if (cached) {
        logProvider("BistProvider", `ticker ${internal} last-good cache`);
        return cached;
      }
      throw new Error(`No BIST quote for ${internal}`);
    }

    lastGood.set(internal, ticker);
    logProvider("BistProvider", `ticker ${internal} ${ticker.last}`);
    return ticker;
  }

  async getKlines(symbol: string, interval: string, limit = 300): Promise<Candle[]> {
    if (!isBistSymbol(symbol)) throw new Error(`Not a BIST symbol: ${symbol}`);
    const internal = internalOf(symbol);
    const yahoo = await tryYahooKlines(internal, interval, limit);
    if (yahoo?.length) return yahoo;
    const lookback = interval === "1w" ? 900 : 400;
    const bars = await barsFor(internal, lookback);
    const candles: Candle[] = [];
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i]!;
      const prevClose = bars[i - 1]?.close ?? bar.close;
      candles.push({
        time: Math.floor(bar.time / 1000),
        open: prevClose,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      });
    }
    return candles.slice(-limit);
  }

  connectMarketStream(symbols: string[], onTicker: (t: Ticker) => void): () => void {
    const list = [...new Set(symbols.filter(isBistSymbol).map(internalOf))];
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try {
        await refreshSabahQuotes(true);
      } catch (err) {
        logProvider("BistProvider", `sabah bulk failed: ${(err as Error).message}`);
      }
      await Promise.all(
        list.map(async (s) => {
          if (stopped) return;
          try {
            onTicker(await this.getTicker(s));
          } catch (err) {
            logProvider("BistProvider", `poll ${s} failed: ${(err as Error).message}`);
          }
        }),
      );
    };
    void tick();
    const timer = setInterval(() => void tick(), 20_000);
    logProvider("BistProvider", `polling ${list.length} BIST symbols (sabah delayed + iş yatırım)`);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }
}
