import type { Candle, NormalizedBalance, NormalizedFill, NormalizedPosition, Ticker } from "@portfolio/shared";
import { toInternalSymbol } from "../../lib/symbol.js";
import type { IAccountProvider, IMarketDataProvider, ProviderCredentials } from "../types.js";

const START: Record<string, number> = {
  "BTC/USDT": 112_850,
  "ETH/USDT": 3_520,
  "SOL/USDT": 178,
  "BNB/USDT": 680,
  "AVAX/USDT": 28,
  "XRP/USDT": 2.4,
  "XAUT/USDT": 2_650,
  "USDT/USDT": 1,
  "USDT/TRY": 48.15,
  "AAPL/USD": 228,
  "NVDA/USD": 132,
  "EUR/USD": 1.09,
};

function walk(last: number) {
  const drift = (Math.random() - 0.49) * last * 0.0008;
  return Math.max(last * 0.2, last + drift);
}

export class MockMarketProvider implements IMarketDataProvider {
  readonly id: string;
  readonly supportsWebsocket = true;
  private prices = new Map<string, number>(Object.entries(START));

  constructor(id: string) {
    this.id = id;
  }

  async getTicker(symbol: string): Promise<Ticker> {
    const internal = toInternalSymbol(symbol);
    const last = this.prices.get(internal) ?? 100;
    const next = walk(last);
    this.prices.set(internal, next);
    return {
      symbol: internal,
      provider: this.id,
      bid: next * 0.9999,
      ask: next * 1.0001,
      last: next,
      change24h: ((next - last) / last) * 100 + 1.2,
      high24h: next * 1.02,
      low24h: next * 0.97,
      volume24h: 12_000 + Math.random() * 4000,
      timestamp: Date.now(),
    };
  }

  async getKlines(symbol: string, _interval: string, limit = 200): Promise<Candle[]> {
    const internal = toInternalSymbol(symbol);
    let px = this.prices.get(internal) ?? 100;
    const now = Math.floor(Date.now() / 1000);
    const out: Candle[] = [];
    for (let i = limit; i >= 0; i--) {
      const open = px;
      px = walk(px);
      out.push({
        time: now - i * 3600,
        open,
        high: Math.max(open, px) * 1.004,
        low: Math.min(open, px) * 0.996,
        close: px,
        volume: 100 + Math.random() * 50,
      });
    }
    return out;
  }

  connectMarketStream(symbols: string[], onTicker: (t: Ticker) => void): () => void {
    const timer = setInterval(() => {
      for (const s of symbols) {
        void this.getTicker(s).then(onTicker);
      }
    }, 1200);
    return () => clearInterval(timer);
  }
}

export class MockAccountProvider implements IAccountProvider {
  readonly id: string;
  constructor(id: string) {
    this.id = id;
  }

  async testConnection(_creds: ProviderCredentials) {
    return { ok: true, message: `${this.id} mock connection successful` };
  }

  async getBalances(): Promise<NormalizedBalance[]> {
    if (this.id === "binance") {
      return [
        { asset: "BTC", free: 0.84, locked: 0, total: 0.84 },
        { asset: "ETH", free: 6.2, locked: 0, total: 6.2 },
        { asset: "SOL", free: 48, locked: 0, total: 48 },
        { asset: "USDT", free: 12_400, locked: 0, total: 12_400 },
      ];
    }
    return [
      { asset: "BTC", free: 0.21, locked: 0, total: 0.21 },
      { asset: "ETH", free: 2.4, locked: 0, total: 2.4 },
      { asset: "USDT", free: 8_800, locked: 0, total: 8_800 },
    ];
  }

  async getPositions(): Promise<NormalizedPosition[]> {
    if (this.id === "binance") {
      return [
        {
          provider: "binance",
          symbol: "BTC/USDT",
          asset: "BTC",
          quoteAsset: "USDT",
          positionType: "LONG",
          side: "LONG",
          quantity: 0.84,
          averageEntryPrice: 102_400,
          currentPrice: 112_850,
          leverage: 1,
          stopLoss: 96_000,
          takeProfit: 128_000,
        },
        {
          provider: "binance",
          symbol: "ETH/USDT",
          asset: "ETH",
          quoteAsset: "USDT",
          positionType: "SPOT",
          side: "LONG",
          quantity: 6.2,
          averageEntryPrice: 3_180,
          currentPrice: 3_520,
          leverage: 1,
        },
        {
          provider: "binance",
          symbol: "SOL/USDT",
          asset: "SOL",
          quoteAsset: "USDT",
          positionType: "PERPETUAL",
          side: "LONG",
          quantity: 48,
          averageEntryPrice: 152,
          currentPrice: 178,
          leverage: 3,
          liquidationPrice: 98,
        },
      ];
    }
    return [
      {
        provider: "okx",
        symbol: "BTC/USDT",
        asset: "BTC",
        quoteAsset: "USDT",
        positionType: "SPOT",
        side: "LONG",
        quantity: 0.21,
        averageEntryPrice: 98_500,
        currentPrice: 112_850,
        leverage: 1,
      },
      {
        provider: "okx",
        symbol: "ETH/USDT",
        asset: "ETH",
        quoteAsset: "USDT",
        positionType: "SHORT",
        side: "SHORT",
        quantity: 1.1,
        averageEntryPrice: 3_680,
        currentPrice: 3_520,
        leverage: 2,
      },
    ];
  }

  async getTransactions(): Promise<NormalizedFill[]> {
    return [];
  }
}
