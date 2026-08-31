import { createHmac } from "node:crypto";
import WebSocket from "ws";
import type { Candle, NormalizedBalance, NormalizedFill, NormalizedPosition, Ticker } from "@portfolio/shared";
import { logProvider } from "../../logger.js";
import { rateLimiters } from "../../lib/rateLimiter.js";
import { HttpError, withBackoff } from "../../lib/retry.js";
import { splitInternal, toInternalSymbol, toProviderSymbol } from "../../lib/symbol.js";
import type { IAccountProvider, IMarketDataProvider, ProviderCredentials } from "../types.js";

const SPOT_REST = "https://api.binance.com";
const FAPI_REST = "https://fapi.binance.com";
const SPOT_WS = "wss://stream.binance.com:9443/stream";
const FUTURES_WS = "wss://fstream.binance.com/stream";

const INTERVAL_MAP: Record<string, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
  "1d": "1d",
  "1w": "1w",
};

async function binanceFetch(url: string, init?: RequestInit, weight = 1): Promise<Response> {
  await rateLimiters.binance.acquire(weight);
  const res = await fetch(url, init);
  if (res.status === 429 || res.status === 418) {
    const retryAfter = Number(res.headers.get("Retry-After") ?? 1);
    throw new HttpError(res.status, `Binance rate limited (${res.status})`, retryAfter);
  }
  if (!res.ok) {
    const text = await res.text();
    throw new HttpError(res.status, `Binance ${res.status}: ${text.slice(0, 200)}`);
  }
  return res;
}

function signQuery(secret: string, params: Record<string, string | number>): string {
  const qs = new URLSearchParams(
    Object.entries(params).map(([k, v]) => [k, String(v)]),
  ).toString();
  const signature = createHmac("sha256", secret).update(qs).digest("hex");
  return `${qs}&signature=${signature}`;
}

function tickerFrom24hr(symbolInternal: string, row: Record<string, string>): Ticker {
  return {
    symbol: symbolInternal,
    provider: "binance",
    bid: Number(row.bidPrice ?? 0),
    ask: Number(row.askPrice ?? 0),
    last: Number(row.lastPrice ?? row.c ?? 0),
    change24h: Number(row.priceChangePercent ?? row.P ?? 0),
    high24h: Number(row.highPrice ?? row.h ?? 0),
    low24h: Number(row.lowPrice ?? row.l ?? 0),
    volume24h: Number(row.volume ?? row.v ?? 0),
    timestamp: Number(row.closeTime ?? row.E ?? Date.now()),
  };
}

export class BinanceMarketProvider implements IMarketDataProvider {
  readonly id = "binance";
  readonly supportsWebsocket = true;

  async getTicker(symbol: string): Promise<Ticker> {
    const pair = toProviderSymbol(symbol, "binance");
    const internal = toInternalSymbol(symbol);
    return withBackoff(async () => {
      const res = await binanceFetch(`${SPOT_REST}/api/v3/ticker/24hr?symbol=${pair}`, undefined, 2);
      const json = (await res.json()) as Record<string, string>;
      logProvider("BinanceProvider", `ticker ${internal}`);
      return tickerFrom24hr(internal, json);
    });
  }

  async getKlines(symbol: string, interval: string, limit = 500): Promise<Candle[]> {
    const pair = toProviderSymbol(symbol, "binance");
    const iv = INTERVAL_MAP[interval] ?? "1h";
    return withBackoff(async () => {
      const res = await binanceFetch(
        `${SPOT_REST}/api/v3/klines?symbol=${pair}&interval=${iv}&limit=${limit}`,
        undefined,
        2,
      );
      const rows = (await res.json()) as (number | string)[][];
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
    const streams = symbols
      .map((s) => `${toProviderSymbol(s, "binance").toLowerCase()}@ticker`)
      .join("/");
    const url = `${SPOT_WS}?streams=${streams}`;
    let ws: WebSocket | null = null;
    let closed = false;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(url);
      ws.on("open", () => {
        attempt = 0;
        logProvider("BinanceProvider", `market stream connected (${symbols.length} symbols)`);
      });
      ws.on("message", (data) => {
        try {
          const msg = JSON.parse(String(data)) as { data?: Record<string, string> };
          const d = msg.data ?? (msg as unknown as Record<string, string>);
          if (!d?.s) return;
          onTicker(tickerFrom24hr(toInternalSymbol(d.s), d));
        } catch {
          /* ignore malformed frames */
        }
      });
      ws.on("close", () => {
        if (closed) return;
        const wait = Math.min(1000 * 2 ** attempt++, 15_000);
        logProvider("BinanceProvider", `market stream closed, reconnect in ${wait}ms`);
        setTimeout(connect, wait);
      });
      ws.on("error", () => ws?.close());
    };

    connect();
    return () => {
      closed = true;
      ws?.close();
    };
  }
}

export class BinanceAccountProvider implements IAccountProvider {
  readonly id = "binance";

  private async signed(
    creds: ProviderCredentials,
    base: string,
    path: string,
    params: Record<string, string | number> = {},
    weight = 10,
  ) {
    const query = signQuery(creds.apiSecret, {
      ...params,
      timestamp: Date.now(),
      recvWindow: 5000,
    });
    const res = await binanceFetch(`${base}${path}?${query}`, {
      headers: { "X-MBX-APIKEY": creds.apiKey },
    }, weight);
    return res.json();
  }

  async testConnection(creds: ProviderCredentials) {
    try {
      await this.signed(creds, SPOT_REST, "/api/v3/account", {}, 20);
      logProvider("BinanceProvider", "connection successful");
      return { ok: true, message: "Binance read access verified" };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  async getBalances(creds: ProviderCredentials): Promise<NormalizedBalance[]> {
    const data = (await this.signed(creds, SPOT_REST, "/api/v3/account", {}, 20)) as {
      balances: { asset: string; free: string; locked: string }[];
    };
    return data.balances
      .map((b) => ({
        asset: b.asset,
        free: Number(b.free),
        locked: Number(b.locked),
        total: Number(b.free) + Number(b.locked),
      }))
      .filter((b) => b.total > 0);
  }

  async getPositions(creds: ProviderCredentials): Promise<NormalizedPosition[]> {
    const out: NormalizedPosition[] = [];
    const balances = await this.getBalances(creds);
    for (const b of balances) {
      if (b.asset === "USDT" || b.asset === "USDC" || b.asset === "FDUSD") continue;
      out.push({
        provider: "binance",
        symbol: `${b.asset}/USDT`,
        asset: b.asset,
        quoteAsset: "USDT",
        positionType: "SPOT",
        side: "LONG",
        quantity: b.total,
        averageEntryPrice: 0,
        currentPrice: 0,
        leverage: 1,
      });
    }
    try {
      const positions = (await this.signed(creds, FAPI_REST, "/fapi/v3/positionRisk", {}, 5)) as Array<
        Record<string, string>
      >;
      for (const p of positions) {
        const amt = Number(p.positionAmt ?? 0);
        if (!amt) continue;
        const { base, quote } = splitInternal(toInternalSymbol(p.symbol));
        out.push({
          provider: "binance",
          symbol: `${base}/${quote}`,
          asset: base,
          quoteAsset: quote,
          positionType: "PERPETUAL",
          side: amt > 0 ? "LONG" : "SHORT",
          quantity: Math.abs(amt),
          averageEntryPrice: Number(p.entryPrice ?? 0),
          currentPrice: Number(p.markPrice ?? 0),
          leverage: Number(p.leverage ?? 1),
          liquidationPrice: Number(p.liquidationPrice || 0) || null,
          unrealizedPnl: Number(p.unRealizedProfit ?? 0),
        });
      }
    } catch (err) {
      logProvider("BinanceProvider", `futures positions skipped: ${(err as Error).message}`);
    }
    return out;
  }

  async getTransactions(creds: ProviderCredentials, since?: Date): Promise<NormalizedFill[]> {
    const fills: NormalizedFill[] = [];
    const startTime = since?.getTime();
    const symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
    for (const symbol of symbols) {
      try {
        const trades = (await this.signed(creds, SPOT_REST, "/api/v3/myTrades", {
          symbol,
          ...(startTime ? { startTime } : {}),
        }, 20)) as Array<Record<string, string | boolean | number>>;
        for (const t of trades) {
          const qty = Number(t.qty);
          const price = Number(t.price);
          fills.push({
            provider: "binance",
            externalId: `binance-trade-${t.id}`,
            asset: toInternalSymbol(symbol).split("/")[0],
            symbol: toInternalSymbol(symbol),
            type: t.isBuyer ? "BUY" : "SELL",
            side: t.isBuyer ? "BUY" : "SELL",
            quantity: qty,
            price,
            fee: Number(t.commission ?? 0),
            feeAsset: String(t.commissionAsset ?? ""),
            total: qty * price,
            executedAt: new Date(Number(t.time)).toISOString(),
          });
        }
      } catch (err) {
        logProvider("BinanceProvider", `myTrades ${symbol} skipped: ${(err as Error).message}`);
      }
    }
    try {
      const deposits = (await this.signed(
        creds,
        SPOT_REST,
        "/sapi/v1/capital/deposit/hisrec",
        startTime ? { startTime } : {},
        1,
      )) as Array<Record<string, string | number>>;
      for (const d of deposits) {
        fills.push({
          provider: "binance",
          externalId: `binance-dep-${d.id ?? d.txId}`,
          asset: String(d.coin),
          symbol: `${d.coin}/USDT`,
          type: "DEPOSIT",
          quantity: Number(d.amount),
          price: 0,
          fee: 0,
          total: Number(d.amount),
          executedAt: new Date(Number(d.insertTime)).toISOString(),
        });
      }
    } catch (err) {
      logProvider("BinanceProvider", `deposits skipped: ${(err as Error).message}`);
    }
    try {
      const withdrawals = (await this.signed(
        creds,
        SPOT_REST,
        "/sapi/v1/capital/withdraw/history",
        startTime ? { startTime } : {},
        1,
      )) as Array<Record<string, string | number>>;
      for (const w of withdrawals) {
        fills.push({
          provider: "binance",
          externalId: `binance-wd-${w.id}`,
          asset: String(w.coin),
          symbol: `${w.coin}/USDT`,
          type: "WITHDRAWAL",
          quantity: Number(w.amount),
          price: 0,
          fee: Number(w.transactionFee ?? 0),
          total: Number(w.amount),
          executedAt: new Date(Number(w.applyTime || w.completeTime || Date.now())).toISOString(),
        });
      }
    } catch (err) {
      logProvider("BinanceProvider", `withdrawals skipped: ${(err as Error).message}`);
    }
    return fills;
  }
}

export { SPOT_WS, FUTURES_WS };
