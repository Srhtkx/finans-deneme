export function formatMoney(n: number, currency: string, digits = 0) {
  try {
    return new Intl.NumberFormat("tr-TR", {
      style: "currency",
      currency,
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    }).format(n);
  } catch {
    return `${n.toFixed(digits)} ${currency}`;
  }
}

export function formatQty(n: number, d = 4) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: d }).format(n);
}

export function formatPct(n: number, d = 2) {
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(d)}%`;
}

export function formatUsd(n: number, d = 2) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: d,
  }).format(n);
}

export function providerLabel(id: string) {
  switch (id) {
    case "bist":
      return "Borsa İstanbul";
    case "tefas":
      return "TEFAS";
    case "binance":
      return "Binance";
    case "okx":
      return "OKX";
    case "coingecko":
      return "CoinGecko";
    case "manual":
      return "Manual";
    default:
      return id;
  }
}

export function formatPrice(symbol: string, n: number, digits = 2) {
  if (symbol.endsWith("/TRY")) {
    const d = n > 0 && n < 10 ? 4 : n < 100 ? 3 : digits;
    return formatMoney(n, "TRY", d);
  }
  return formatUsd(n, digits);
}

export function pnlClass(n: number) {
  if (n > 0) return "text-gain";
  if (n < 0) return "text-loss";
  return "text-mute";
}

export function timeAgo(ts: number) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s} sn önce`;
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86_400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86_400)} g önce`;
}
