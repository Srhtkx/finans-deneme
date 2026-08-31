const QUOTES = [
  "USDT",
  "USDC",
  "BUSD",
  "FDUSD",
  "TUSD",
  "DAI",
  "BTC",
  "ETH",
  "BNB",
  "TRY",
  "EUR",
  "GBP",
  "USD",
  "BRL",
  "BIDR",
];

export function toInternalSymbol(raw: string): string {
  if (!raw) return "";
  let s = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (s.endsWith(".IS")) return `${s.slice(0, -3)}/TRY`;
  s = s.replace(/[-_]/g, "/");
  s = s.replace(/\/(SWAP|FUTURES|PERP)$/i, "");
  s = s.replace(/-(SWAP|FUTURES|PERP)$/i, "");
  if (s.includes("/")) {
    const [base, quote] = s.split("/").filter(Boolean);
    if (base && quote) return `${base}/${quote.replace(/\/.*/, "")}`;
  }
  for (const q of QUOTES) {
    if (s.endsWith(q) && s.length > q.length) {
      return `${s.slice(0, s.length - q.length)}/${q}`;
    }
  }
  return s;
}

export function splitInternal(symbol: string): { base: string; quote: string } {
  const internal = toInternalSymbol(symbol);
  const [base, quote = "USDT"] = internal.split("/");
  return { base, quote };
}

export function toProviderSymbol(internal: string, provider: string, instType?: string): string {
  const { base, quote } = splitInternal(internal);
  switch (provider) {
    case "binance":
      return `${base}${quote}`;
    case "mexc":
      return `${base}${quote}`;
    case "okx":
      if (instType === "SWAP" || instType === "PERPETUAL") return `${base}-${quote}-SWAP`;
      if (instType === "FUTURES") return `${base}-${quote}`;
      return `${base}-${quote}`;
    case "bist":
      return `${base}.IS`;
    case "tefas":
      return base;
    default:
      return `${base}/${quote}`;
  }
}

export function parseOkxInstId(instId: string): {
  symbol: string;
  asset: string;
  quoteAsset: string;
  positionType: "SPOT" | "PERPETUAL" | "FUTURES" | "OPTION";
} {
  const parts = instId.toUpperCase().split("-");
  const asset = parts[0] ?? instId;
  const quoteAsset = parts[1] ?? "USDT";
  let positionType: "SPOT" | "PERPETUAL" | "FUTURES" | "OPTION" = "SPOT";
  if (parts.includes("SWAP")) positionType = "PERPETUAL";
  else if (parts.length >= 3 && /^\d/.test(parts[2] ?? "")) {
    positionType = parts[3] ? "OPTION" : "FUTURES";
  }
  return { symbol: `${asset}/${quoteAsset}`, asset, quoteAsset, positionType };
}
