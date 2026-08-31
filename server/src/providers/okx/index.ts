import { createHmac } from "node:crypto";
import WebSocket from "ws";
import type { Candle, NormalizedBalance, NormalizedFill, NormalizedPosition, Ticker } from "@portfolio/shared";
import { logProvider } from "../../logger.js";
import { rateLimiters } from "../../lib/rateLimiter.js";
import { HttpError, withBackoff } from "../../lib/retry.js";
import { parseOkxInstId, toInternalSymbol, toProviderSymbol } from "../../lib/symbol.js";
import type { IAccountProvider, IMarketDataProvider, ProviderCredentials } from "../types.js";

const REST = "https://openapi.okx.com";
export const OKX_PUBLIC_WS = "wss://ws.okx.com:8443/ws/v5/public";
export const OKX_PRIVATE_WS = "wss://ws.okx.com:8443/ws/v5/private";

const BAR_MAP: Record<string, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1H",
  "4h": "4H",
  "1d": "1D",
  "1w": "1W",
};

function signOkx(secret: string, timestamp: string, method: string, path: string, body = "") {
  return createHmac("sha256", secret).update(timestamp + method + path + body).digest("base64");
}

async function okxFetch(path: string, init?: RequestInit): Promise<Response> {
  await rateLimiters.okx.acquire(1);
  const res = await fetch(`${REST}${path}`, init);
  if (res.status === 429) throw new HttpError(429, "OKX rate limited", 1);
  const json = (await res.json()) as { code?: string; msg?: string; data?: unknown };
  if (!res.ok || (json.code && json.code !== "0")) {
    throw new HttpError(res.status, `OKX ${json.code ?? res.status}: ${json.msg ?? ""}`);
  }
  return new Response(JSON.stringify(json), { status: 200 });
}

function tickerFromOkx(internal: string, row: Record<string, string>): Ticker {
  const last = Number(row.last ?? 0);
  const open = Number(row.open24h ?? row.sodUtc8 ?? last);
  const change = open ? ((last - open) / open) * 100 : 0;
  return {
    symbol: internal,
    provider: "okx",
    bid: Number(row.bidPx ?? 0),
    ask: Number(row.askPx ?? 0),
    last,
    change24h: change,
    high24h: Number(row.high24h ?? 0),
    low24h: Number(row.low24h ?? 0),
    volume24h: Number(row.vol24h ?? 0),
    timestamp: Number(row.ts ?? Date.now()),
  };
}

export class OkxMarketProvider implements IMarketDataProvider {
  readonly id = "okx";
  readonly supportsWebsocket = true;

  async getTicker(symbol: string): Promise<Ticker> {
    const instId = toProviderSymbol(symbol, "okx");
    const internal = toInternalSymbol(symbol);
    return withBackoff(async () => {
      const res = await okxFetch(`/api/v5/market/ticker?instId=${instId}`);
      const json = (await res.json()) as { data: Record<string, string>[] };
      const row = json.data?.[0];
      if (!row) throw new Error(`OKX ticker missing for ${instId}`);
      logProvider("OKXProvider", `ticker ${internal}`);
      return tickerFromOkx(internal, row);
    });
  }

  async getKlines(symbol: string, interval: string, limit = 300): Promise<Candle[]> {
    const instId = toProviderSymbol(symbol, "okx");
    const bar = BAR_MAP[interval] ?? "1H";
    return withBackoff(async () => {
      const res = await okxFetch(`/api/v5/market/candles?instId=${instId}&bar=${bar}&limit=${limit}`);
      const json = (await res.json()) as { data: string[][] };
      const rows = [...(json.data ?? [])].reverse();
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
    let ws: WebSocket | null = null;
    let closed = false;
    let attempt = 0;
    let ping: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(OKX_PUBLIC_WS);
      ws.on("open", () => {
        attempt = 0;
        const args = symbols.map((s) => ({ channel: "tickers", instId: toProviderSymbol(s, "okx") }));
        ws?.send(JSON.stringify({ op: "subscribe", args }));
        ping = setInterval(() => ws?.send("ping"), 20_000);
        logProvider("OKXProvider", `market stream connected (${symbols.length} symbols)`);
      });
      ws.on("message", (data) => {
        const raw = String(data);
        if (raw === "pong") return;
        try {
          const msg = JSON.parse(raw) as { data?: Record<string, string>[] };
          for (const row of msg.data ?? []) {
            if (!row.instId) continue;
            onTicker(tickerFromOkx(toInternalSymbol(row.instId), row));
          }
        } catch {
          /* ignore */
        }
      });
      ws.on("close", () => {
        if (ping) clearInterval(ping);
        if (closed) return;
        const wait = Math.min(1000 * 2 ** attempt++, 15_000);
        logProvider("OKXProvider", `market stream closed, reconnect in ${wait}ms`);
        setTimeout(connect, wait);
      });
      ws.on("error", () => ws?.close());
    };

    connect();
    return () => {
      closed = true;
      if (ping) clearInterval(ping);
      ws?.close();
    };
  }
}

export class OkxAccountProvider implements IAccountProvider {
  readonly id = "okx";

  private headers(creds: ProviderCredentials, method: string, path: string, body = "") {
    const timestamp = new Date().toISOString();
    return {
      "OK-ACCESS-KEY": creds.apiKey,
      "OK-ACCESS-SIGN": signOkx(creds.apiSecret, timestamp, method, path, body),
      "OK-ACCESS-TIMESTAMP": timestamp,
      "OK-ACCESS-PASSPHRASE": creds.passphrase ?? "",
      "Content-Type": "application/json",
    };
  }

  private async privateGet(creds: ProviderCredentials, path: string) {
    const res = await okxFetch(path, { headers: this.headers(creds, "GET", path) });
    return (await res.json()) as { data: unknown[] };
  }

  async testConnection(creds: ProviderCredentials) {
    try {
      await this.privateGet(creds, "/api/v5/account/balance");
      logProvider("OKXProvider", "connection successful");
      return { ok: true, message: "OKX read access verified" };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  async getBalances(creds: ProviderCredentials): Promise<NormalizedBalance[]> {
    const json = await this.privateGet(creds, "/api/v5/account/balance");
    const details = ((json.data?.[0] as { details?: Array<Record<string, string>> })?.details) ?? [];
    return details
      .map((d) => ({
        asset: d.ccy,
        free: Number(d.availBal ?? 0),
        locked: Number(d.frozenBal ?? 0),
        total: Number(d.eq ?? d.cashBal ?? 0),
      }))
      .filter((b) => b.total > 0);
  }

  async getPositions(creds: ProviderCredentials): Promise<NormalizedPosition[]> {
    const out: NormalizedPosition[] = [];
    const balances = await this.getBalances(creds);
    for (const b of balances) {
      if (["USDT", "USDC", "USD"].includes(b.asset)) continue;
      out.push({
        provider: "okx",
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
    const json = await this.privateGet(creds, "/api/v5/account/positions");
    const rows = (json.data ?? []) as Array<Record<string, string>>;
    logProvider("OKXProvider", `positions synced: ${rows.length}`);
    for (const p of rows) {
      const qty = Math.abs(Number(p.pos ?? 0));
      if (!qty) continue;
      const parsed = parseOkxInstId(p.instId);
      const posSide = (p.posSide ?? "").toLowerCase();
      const side = posSide === "short" || Number(p.pos) < 0 ? "SHORT" : "LONG";
      out.push({
        provider: "okx",
        symbol: parsed.symbol,
        asset: parsed.asset,
        quoteAsset: parsed.quoteAsset,
        positionType: parsed.positionType === "SPOT" ? "PERPETUAL" : parsed.positionType,
        side,
        quantity: qty,
        averageEntryPrice: Number(p.avgPx ?? 0),
        currentPrice: Number(p.markPx ?? p.last ?? 0),
        leverage: Number(p.lever ?? 1),
        liquidationPrice: Number(p.liqPx || 0) || null,
        unrealizedPnl: Number(p.upl ?? 0),
      });
    }
    return out;
  }

  async getTransactions(creds: ProviderCredentials, since?: Date): Promise<NormalizedFill[]> {
    const fills: NormalizedFill[] = [];
    const begin = since ? `&begin=${since.getTime()}` : "";
    try {
      const json = await this.privateGet(creds, `/api/v5/trade/fills-history?instType=SPOT${begin}`);
      for (const t of (json.data ?? []) as Array<Record<string, string>>) {
        const qty = Number(t.fillSz);
        const price = Number(t.fillPx);
        fills.push({
          provider: "okx",
          externalId: `okx-fill-${t.tradeId}-${t.billId}`,
          asset: parseOkxInstId(t.instId).asset,
          symbol: toInternalSymbol(t.instId),
          type: t.side === "buy" ? "BUY" : "SELL",
          side: t.side === "buy" ? "BUY" : "SELL",
          quantity: qty,
          price,
          fee: Number(t.fee ?? 0),
          feeAsset: t.feeCcy,
          total: qty * price,
          executedAt: new Date(Number(t.ts)).toISOString(),
        });
      }
    } catch (err) {
      logProvider("OKXProvider", `fills skipped: ${(err as Error).message}`);
    }
    try {
      const json = await this.privateGet(creds, `/api/v5/asset/deposit-history`);
      for (const d of (json.data ?? []) as Array<Record<string, string>>) {
        fills.push({
          provider: "okx",
          externalId: `okx-dep-${d.depId ?? d.txId}`,
          asset: d.ccy,
          symbol: `${d.ccy}/USDT`,
          type: "DEPOSIT",
          quantity: Number(d.amt),
          price: 0,
          fee: 0,
          total: Number(d.amt),
          executedAt: new Date(Number(d.ts)).toISOString(),
        });
      }
    } catch (err) {
      logProvider("OKXProvider", `deposits skipped: ${(err as Error).message}`);
    }
    try {
      const json = await this.privateGet(creds, `/api/v5/asset/withdrawal-history`);
      for (const w of (json.data ?? []) as Array<Record<string, string>>) {
        fills.push({
          provider: "okx",
          externalId: `okx-wd-${w.wdId}`,
          asset: w.ccy,
          symbol: `${w.ccy}/USDT`,
          type: "WITHDRAWAL",
          quantity: Number(w.amt),
          price: 0,
          fee: Number(w.fee ?? 0),
          total: Number(w.amt),
          executedAt: new Date(Number(w.ts)).toISOString(),
        });
      }
    } catch (err) {
      logProvider("OKXProvider", `withdrawals skipped: ${(err as Error).message}`);
    }
    return fills;
  }
}
