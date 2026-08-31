import type { Candle, Ticker } from "@portfolio/shared";
import { config } from "../../config.js";
import { logProvider } from "../../logger.js";
import { rateLimiters } from "../../lib/rateLimiter.js";
import { HttpError, withBackoff } from "../../lib/retry.js";
import { splitInternal, toInternalSymbol } from "../../lib/symbol.js";
import type { IMarketDataProvider } from "../types.js";

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  AVAX: "avalanche-2",
  DOT: "polkadot",
  LINK: "chainlink",
  MATIC: "matic-network",
  TON: "the-open-network",
  ATOM: "cosmos",
  LTC: "litecoin",
  NEAR: "near",
  UNI: "uniswap",
  AAVE: "aave",
  ARB: "arbitrum",
  OP: "optimism",
  SUI: "sui",
  APT: "aptos",
  PEPE: "pepe",
  SHIB: "shiba-inu",
  USDT: "tether",
  USDC: "usd-coin",
};

function baseUrl() {
  return config.coingeckoPlan === "pro"
    ? "https://pro-api.coingecko.com/api/v3"
    : "https://api.coingecko.com/api/v3";
}

function headers(): Record<string, string> {
  if (!config.coingeckoKey) return {};
  return config.coingeckoPlan === "pro"
    ? { "x-cg-pro-api-key": config.coingeckoKey }
    : { "x-cg-demo-api-key": config.coingeckoKey };
}

async function cgFetch(path: string): Promise<Response> {
  await rateLimiters.coingecko.acquire(1);
  const res = await fetch(`${baseUrl()}${path}`, { headers: headers() });
  if (res.status === 429) throw new HttpError(429, "CoinGecko rate limited", 30);
  if (!res.ok) throw new HttpError(res.status, `CoinGecko ${res.status}`);
  return res;
}

export class CoinGeckoMarketProvider implements IMarketDataProvider {
  readonly id = "coingecko";
  readonly supportsWebsocket = false;

  coinId(symbol: string): string | undefined {
    const { base } = splitInternal(symbol);
    return COINGECKO_IDS[base] ?? COINGECKO_IDS[symbol.toUpperCase()];
  }

  async getTicker(symbol: string): Promise<Ticker> {
    const internal = toInternalSymbol(symbol);
    const id = this.coinId(internal);
    if (!id) throw new Error(`CoinGecko has no mapping for ${internal}`);
    return withBackoff(async () => {
      const res = await cgFetch(
        `/coins/markets?vs_currency=usd&ids=${id}&order=market_cap_desc&per_page=1&page=1&sparkline=false&price_change_percentage=24h`,
      );
      const rows = (await res.json()) as Array<Record<string, number | string>>;
      const row = rows[0];
      if (!row) throw new Error(`CoinGecko empty markets for ${id}`);
      const last = Number(row.current_price);
      logProvider("CoinGeckoProvider", `ticker ${internal}`);
      return {
        symbol: internal,
        provider: "coingecko",
        bid: last,
        ask: last,
        last,
        change24h: Number(row.price_change_percentage_24h ?? 0),
        high24h: Number(row.high_24h ?? last),
        low24h: Number(row.low_24h ?? last),
        volume24h: Number(row.total_volume ?? 0),
        timestamp: Date.now(),
      };
    });
  }

  async getKlines(symbol: string, _interval: string, limit = 180): Promise<Candle[]> {
    const id = this.coinId(symbol);
    if (!id) throw new Error(`CoinGecko has no mapping for ${symbol}`);
    const days = Math.min(365, Math.max(1, Math.ceil(limit / 24)));
    return withBackoff(async () => {
      const res = await cgFetch(`/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
      const json = (await res.json()) as { prices: [number, number][]; total_volumes: [number, number][] };
      const volumes = new Map((json.total_volumes ?? []).map(([t, v]) => [t, v]));
      return (json.prices ?? []).slice(-limit).map(([t, p]) => ({
        time: Math.floor(t / 1000),
        open: p,
        high: p,
        low: p,
        close: p,
        volume: volumes.get(t) ?? 0,
      }));
    });
  }

  async getCoin(id: string) {
    const res = await cgFetch(`/coins/${id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`);
    return res.json();
  }

  async getSimplePrices(ids: string[], vs: string[]) {
    const res = await cgFetch(
      `/simple/price?ids=${ids.join(",")}&vs_currencies=${vs.join(",")}&include_24hr_change=true`,
    );
    return res.json() as Promise<Record<string, Record<string, number>>>;
  }
}

export { COINGECKO_IDS };
