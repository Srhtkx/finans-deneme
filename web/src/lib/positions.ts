import type { Ticker } from "@portfolio/shared";
import type { PositionRow } from "../stores/app";

export const PROVIDER_ORDER = ["binance", "okx", "bist", "tefas", "coingecko", "manual"] as const;

export function providerKind(id: string) {
  switch (id) {
    case "binance":
    case "okx":
    case "coingecko":
      return "Kripto";
    case "bist":
      return "Hisse";
    case "tefas":
      return "Yatırım fonu";
    case "manual":
      return "Manuel";
    default:
      return "Portföy";
  }
}

export function applyLivePrice(p: PositionRow, prices: Record<string, Ticker>): PositionRow {
  const ticker = prices[`${p.provider}:${p.symbol}`] ?? prices[p.symbol];
  const last = ticker?.last;
  if (!last || last <= 0 || !p.currentPrice) return p;
  const ratio = last / p.currentPrice;
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) < 1e-12) return p;
  const valueBase = p.valueBase * ratio;
  const pnlBase = p.side === "SHORT" ? p.investedBase - valueBase : valueBase - p.investedBase;
  const pnlPercent = p.investedBase ? (pnlBase / p.investedBase) * 100 : p.pnlPercent;
  return { ...p, currentPrice: last, currentValue: p.currentValue * ratio, valueBase, pnlBase, pnlPercent };
}

export function totalsOf(rows: PositionRow[]) {
  const value = rows.reduce((s, p) => s + p.valueBase, 0);
  const invested = rows.reduce((s, p) => s + p.investedBase, 0);
  const pnl = rows.reduce((s, p) => s + p.pnlBase, 0);
  const pct = invested ? (pnl / invested) * 100 : 0;
  return { value, invested, pnl, pct, count: rows.length };
}

export function groupByProvider(rows: PositionRow[]) {
  const map = new Map<string, PositionRow[]>();
  for (const p of rows) {
    const list = map.get(p.provider) ?? [];
    list.push(p);
    map.set(p.provider, list);
  }
  return [...map.keys()]
    .sort((a, b) => {
      const ia = PROVIDER_ORDER.indexOf(a as (typeof PROVIDER_ORDER)[number]);
      const ib = PROVIDER_ORDER.indexOf(b as (typeof PROVIDER_ORDER)[number]);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    })
    .map((provider) => {
      const list = map.get(provider)!;
      return { provider, rows: list, ...totalsOf(list) };
    });
}
