import { splitInternal, toInternalSymbol } from "../../lib/symbol.js";

export const BIST_STOCKS: { ticker: string; name: string }[] = [
  { ticker: "THYAO", name: "Türk Hava Yolları" },
  { ticker: "GARAN", name: "Garanti BBVA" },
  { ticker: "AKBNK", name: "Akbank" },
  { ticker: "YKBNK", name: "Yapı Kredi" },
  { ticker: "ISCTR", name: "İş Bankası (C)" },
  { ticker: "VAKBN", name: "VakıfBank" },
  { ticker: "HALKB", name: "Halkbank" },
  { ticker: "EREGL", name: "Ereğli Demir Çelik" },
  { ticker: "SASA", name: "Sasa Polyester" },
  { ticker: "ASELS", name: "Aselsan" },
  { ticker: "TUPRS", name: "Tüpraş" },
  { ticker: "BIMAS", name: "BİM" },
  { ticker: "KCHOL", name: "Koç Holding" },
  { ticker: "SAHOL", name: "Sabancı Holding" },
  { ticker: "SISE", name: "Şişecam" },
  { ticker: "TCELL", name: "Turkcell" },
  { ticker: "TOASO", name: "Tofaş" },
  { ticker: "PETKM", name: "Petkim" },
  { ticker: "PGSUS", name: "Pegasus" },
  { ticker: "FROTO", name: "Ford Otosan" },
  { ticker: "TAVHL", name: "TAV Havalimanları" },
  { ticker: "EKGYO", name: "Emlak Konut GYO" },
  { ticker: "KOZAL", name: "Koza Altın" },
  { ticker: "KOZAA", name: "Koza Anadolu" },
  { ticker: "HEKTS", name: "Hektaş" },
  { ticker: "MGROS", name: "Migros" },
  { ticker: "ARCLK", name: "Arçelik" },
  { ticker: "ENKAI", name: "Enka İnşaat" },
  { ticker: "TTKOM", name: "Türk Telekom" },
  { ticker: "SOKM", name: "Şok Marketler" },
];

/** Liquid BIST names used for routing when the quote is omitted. */
export const BIST_TICKERS = new Set([
  ...BIST_STOCKS.map((s) => s.ticker),
  "XU100",
  "XU030",
  "XBANK",
]);

export const BIST_WATCHLIST = [
  "THYAO/TRY",
  "GARAN/TRY",
  "AKBNK/TRY",
  "EREGL/TRY",
  "ASELS/TRY",
  "TUPRS/TRY",
  "BIMAS/TRY",
  "KCHOL/TRY",
  "PGSUS/TRY",
  "SASA/TRY",
];

const CRYPTO_BASE = new Set([
  "BTC",
  "ETH",
  "SOL",
  "BNB",
  "XRP",
  "ADA",
  "DOGE",
  "AVAX",
  "DOT",
  "LINK",
  "TON",
  "ATOM",
  "LTC",
  "NEAR",
  "UNI",
  "AAVE",
  "ARB",
  "OP",
  "SUI",
  "APT",
  "PEPE",
  "SHIB",
  "USDT",
  "USDC",
  "FDUSD",
]);

export function isBistSymbol(raw: string): boolean {
  const s = raw.trim().toUpperCase();
  if (s.endsWith(".IS") || s.includes(".IS/") || s.endsWith("/IS")) return true;
  const { base, quote } = splitInternal(s.includes("/") || s.includes(".") ? s.replace(".IS", "") : s);
  if (BIST_TICKERS.has(base)) return true;
  if (quote === "TRY" && !CRYPTO_BASE.has(base) && base !== "TRY" && base.length >= 4 && base.length <= 6) return true;
  return false;
}

export function toYahooBistSymbol(internal: string): string {
  let s = internal.trim().toUpperCase().replace(".IS", "");
  const { base } = splitInternal(s.includes("/") ? s : `${s}/TRY`);
  return `${base}.IS`;
}

export function normalizeBistSymbol(raw: string): string {
  const s = toInternalSymbol(raw.replace(/\.IS$/i, ""));
  if (s.includes("/")) return s.endsWith("/IS") ? `${s.split("/")[0]}/TRY` : s;
  return `${s}/TRY`;
}
