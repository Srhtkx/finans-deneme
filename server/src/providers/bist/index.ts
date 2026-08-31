import type { Candle, Ticker } from "@portfolio/shared";
import { logProvider } from "../../logger.js";
import { splitInternal, toInternalSymbol } from "../../lib/symbol.js";
import type { IMarketDataProvider } from "../types.js";
import { fetchIsBars } from "./isyatirim.js";
import { isBistSymbol } from "./symbols.js";
import { tryYahooIntradayTicker, tryYahooKlines } from "./yahoo.js";

function internalOf(symbol: string): string {
  const internal = toInternalSymbol(symbol);
  return internal.includes("/") ? internal : `${splitInternal(internal).base}/TRY`;
}

export class BistMarketProvider implements IMarketDataProvider {
  readonly id = "bist";
  readonly supportsWebsocket = false;

  async getTicker(symbol: string): Promise<Ticker> {
    if (!isBistSymbol(symbol)) throw new Error(`Not a BIST symbol: ${symbol}`);
    const internal = internalOf(symbol);
    const bars = await fetchIsBars(internal, 14);
    const lastBar = bars[bars.length - 1];
    if (!lastBar) throw new Error(`No İş Yatırım bars for ${internal}`);
    const prev = bars[bars.length - 2]?.close ?? lastBar.close;
    const session: Ticker = {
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
    const live = await tryYahooIntradayTicker(internal);
    if (live && live.last > 0 && live.timestamp >= session.timestamp) {
      logProvider("BistProvider", `ticker ${internal} yahoo overlay ${live.last}`);
      return {
        ...session,
        bid: live.last,
        ask: live.last,
        last: live.last,
        change24h: live.change24h || session.change24h,
        high24h: live.high24h || session.high24h,
        low24h: live.low24h || session.low24h,
        volume24h: live.volume24h || session.volume24h,
        timestamp: live.timestamp,
      };
    }
    logProvider("BistProvider", `ticker ${internal} ${lastBar.close} (${lastBar.date})`);
    return session;
  }

  async getKlines(symbol: string, interval: string, limit = 300): Promise<Candle[]> {
    if (!isBistSymbol(symbol)) throw new Error(`Not a BIST symbol: ${symbol}`);
    const internal = internalOf(symbol);
    const yahoo = await tryYahooKlines(internal, interval, limit);
    if (yahoo?.length) return yahoo;
    const lookback = interval === "1w" ? 900 : 400;
    const bars = await fetchIsBars(internal, lookback);
    const candles: Candle[] = [];
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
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
    logProvider("BistProvider", `polling ${list.length} BIST symbols`);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }
}
