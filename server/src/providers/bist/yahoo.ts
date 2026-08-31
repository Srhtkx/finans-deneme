import type { Candle, Ticker } from "@portfolio/shared";
import { splitInternal, toInternalSymbol } from "../../lib/symbol.js";
import { toYahooBistSymbol } from "./symbols.js";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const CHART_HOSTS = [
  "https://query1.finance.yahoo.com/v8/finance/chart",
  "https://query2.finance.yahoo.com/v8/finance/chart",
];

interface YahooChart {
  chart?: {
    result?: Array<{
      meta?: Record<string, number | string>;
      timestamp?: number[];
      indicators?: { quote?: Array<Record<string, Array<number | null>>> };
    }>;
  };
}

let cookie = "";
let crumb = "";
let hostIndex = 0;
let cooldownUntil = 0;

function cookieHeader(res: Response): string {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  const parts = headers.getSetCookie?.() ?? [];
  if (parts.length) return parts.map((c) => c.split(";")[0] ?? "").filter(Boolean).join("; ");
  const single = res.headers.get("set-cookie");
  return single ? (single.split(";")[0] ?? "") : "";
}

async function refreshSession(): Promise<void> {
  const consent = await fetch("https://fc.yahoo.com", {
    headers: { "User-Agent": UA, Accept: "*/*" },
    redirect: "manual",
    signal: AbortSignal.timeout(5_000),
  });
  cookie = cookieHeader(consent);
  const crumbRes = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", {
    headers: { "User-Agent": UA, Accept: "text/plain", Cookie: cookie },
    signal: AbortSignal.timeout(5_000),
  });
  if (crumbRes.ok) crumb = (await crumbRes.text()).trim().replace(/^"+|"+$/g, "");
}

async function fetchChart(yahooSymbol: string, range: string, interval: string): Promise<YahooChart | null> {
  if (Date.now() < cooldownUntil) return null;
  try {
    if (!cookie) await refreshSession();
    const host = CHART_HOSTS[hostIndex % CHART_HOSTS.length];
    const qs = new URLSearchParams({ range, interval });
    if (crumb) qs.set("crumb", crumb);
    const url = `${host}/${encodeURIComponent(yahooSymbol)}?${qs}`;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json", Cookie: cookie },
      signal: AbortSignal.timeout(6_000),
    });
    if (res.status === 429) {
      hostIndex += 1;
      cooldownUntil = Date.now() + 180_000;
      return null;
    }
    if (res.status === 401 || res.status === 403) {
      cookie = "";
      crumb = "";
      return null;
    }
    if (!res.ok) return null;
    return (await res.json()) as YahooChart;
  } catch {
    return null;
  }
}

export async function tryYahooIntradayTicker(symbol: string): Promise<Ticker | null> {
  const internal = toInternalSymbol(symbol);
  const yahoo = toYahooBistSymbol(internal);
  const json = await fetchChart(yahoo, "1d", "1m");
  const result = json?.chart?.result?.[0];
  const meta = result?.meta;
  if (!meta) return null;
  const last = Number(meta.regularMarketPrice ?? 0);
  if (!last) return null;
  const prev = Number(meta.chartPreviousClose ?? meta.previousClose ?? last);
  const ts = Number(meta.regularMarketTime ?? 0);
  return {
    symbol: internal.includes("/") ? internal : `${splitInternal(internal).base}/TRY`,
    provider: "bist",
    bid: last,
    ask: last,
    last,
    change24h: prev ? ((last - prev) / prev) * 100 : 0,
    high24h: Number(meta.regularMarketDayHigh ?? last),
    low24h: Number(meta.regularMarketDayLow ?? last),
    volume24h: Number(meta.regularMarketVolume ?? 0),
    timestamp: ts > 1_000_000_000_000 ? ts : ts * 1000,
  };
}

const INTERVAL: Record<string, { range: string; interval: string }> = {
  "1m": { range: "1d", interval: "1m" },
  "5m": { range: "5d", interval: "5m" },
  "15m": { range: "5d", interval: "15m" },
  "1h": { range: "1mo", interval: "1h" },
  "4h": { range: "3mo", interval: "1h" },
  "1d": { range: "1y", interval: "1d" },
  "1w": { range: "5y", interval: "1wk" },
};

export async function tryYahooKlines(symbol: string, interval: string, limit: number): Promise<Candle[] | null> {
  const yahoo = toYahooBistSymbol(symbol);
  const map = INTERVAL[interval];
  if (!map || interval === "1d" || interval === "1w") return null;
  const json = await fetchChart(yahoo, map.range, map.interval);
  const result = json?.chart?.result?.[0];
  const ts = result?.timestamp ?? [];
  const q = result?.indicators?.quote?.[0];
  if (!q) return null;
  const out: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const open = q.open?.[i];
    const high = q.high?.[i];
    const low = q.low?.[i];
    const close = q.close?.[i];
    if (open == null || high == null || low == null || close == null) continue;
    out.push({ time: ts[i], open, high, low, close, volume: Number(q.volume?.[i] ?? 0) });
  }
  return out.slice(-limit);
}
