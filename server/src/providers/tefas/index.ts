import type { Candle, Ticker } from "@portfolio/shared";
import { logProvider } from "../../logger.js";
import type { IMarketDataProvider } from "../types.js";
import { fetchTefasBars } from "./client.js";
import { isTefasSymbol, toTefasSymbol } from "./symbols.js";

export class TefasMarketProvider implements IMarketDataProvider {
  readonly id = "tefas";
  readonly supportsWebsocket = false;

  async getTicker(symbol: string): Promise<Ticker> {
    if (!isTefasSymbol(symbol)) throw new Error(`Not a TEFAS fund: ${symbol}`);
    const internal = toTefasSymbol(symbol);
    const bars = await fetchTefasBars(internal, 1);
    const lastBar = bars[bars.length - 1];
    if (!lastBar) throw new Error(`No TEFAS NAV for ${internal}`);
    const prev = bars[bars.length - 2]?.price ?? lastBar.price;
    logProvider("TefasProvider", `ticker ${internal} ${lastBar.price} (${lastBar.date})`);
    return {
      symbol: internal,
      provider: "tefas",
      bid: lastBar.price,
      ask: lastBar.price,
      last: lastBar.price,
      change24h: prev ? ((lastBar.price - prev) / prev) * 100 : 0,
      high24h: lastBar.price,
      low24h: lastBar.price,
      volume24h: 0,
      timestamp: lastBar.time,
    };
  }

  async getKlines(symbol: string, _interval: string, limit = 300): Promise<Candle[]> {
    if (!isTefasSymbol(symbol)) throw new Error(`Not a TEFAS fund: ${symbol}`);
    const bars = await fetchTefasBars(symbol, 12);
    const out: Candle[] = [];
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const open = bars[i - 1]?.price ?? bar.price;
      out.push({
        time: Math.floor(bar.time / 1000),
        open,
        high: Math.max(open, bar.price),
        low: Math.min(open, bar.price),
        close: bar.price,
        volume: 0,
      });
    }
    return out.slice(-limit);
  }

  connectMarketStream(symbols: string[], onTicker: (t: Ticker) => void): () => void {
    const list = [...new Set(symbols.filter(isTefasSymbol).map(toTefasSymbol))];
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      for (const s of list) {
        if (stopped) return;
        try {
          onTicker(await this.getTicker(s));
        } catch (err) {
          logProvider("TefasProvider", `poll ${s} failed: ${(err as Error).message}`);
        }
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 60_000);
    logProvider("TefasProvider", `polling ${list.length} TEFAS funds`);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }
}
