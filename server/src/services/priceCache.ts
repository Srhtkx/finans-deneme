import type { Ticker } from "@portfolio/shared";
import { EventEmitter } from "node:events";

export class PriceCache extends EventEmitter {
  private prices = new Map<string, Ticker>();

  key(symbol: string, provider?: string) {
    return provider ? `${provider}:${symbol}` : symbol;
  }

  set(ticker: Ticker) {
    const prev = this.prices.get(this.key(ticker.symbol, ticker.provider));
    this.prices.set(this.key(ticker.symbol, ticker.provider), ticker);
    this.prices.set(ticker.symbol, ticker);
    if (!prev || prev.last !== ticker.last) {
      this.emit("ticker", ticker);
    }
  }

  get(symbol: string, provider?: string): Ticker | undefined {
    if (provider) return this.prices.get(this.key(symbol, provider)) ?? this.prices.get(symbol);
    return this.prices.get(symbol);
  }

  all(): Ticker[] {
    const seen = new Set<string>();
    const out: Ticker[] = [];
    for (const [k, v] of this.prices) {
      if (k.includes(":")) continue;
      if (seen.has(v.symbol)) continue;
      seen.add(v.symbol);
      out.push(v);
    }
    return out;
  }
}

export const priceCache = new PriceCache();
