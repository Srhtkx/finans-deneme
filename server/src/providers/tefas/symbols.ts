import { splitInternal, toInternalSymbol } from "../../lib/symbol.js";
import { BIST_STOCKS, isBistSymbol } from "../bist/symbols.js";

/** Popular TEFAS funds shown on Piyasalar. Any 3-letter code can be added. */
export const TEFAS_FUNDS: { code: string; name: string }[] = [
  { code: "YAC", name: "Yapı Kredi Portföy İkinci Fon Sepeti" },
  { code: "TTE", name: "İş Portföy BIST Teknoloji" },
  { code: "AFT", name: "Ak Portföy Yeni Teknolojiler Yabancı Hisse" },
  { code: "AU1", name: "A1 Capital Portföy Altın Fonu" },
  { code: "IHK", name: "İş Portföy İş'te Kadın Hisse" },
  { code: "BON", name: "A1 Capital Portföy Borçlanma Araçları" },
];

export const TEFAS_WATCHLIST = TEFAS_FUNDS.map((f) => `${f.code}/TRY`);

const CRYPTO_BASE = new Set([
  "BTC",
  "ETH",
  "SOL",
  "BNB",
  "XRP",
  "ADA",
  "UNI",
  "LTC",
  "DOT",
  "ATOM",
  "NEAR",
  "LINK",
  "AVAX",
  "OP",
  "ARB",
  "SUI",
  "APT",
  "TON",
  "AAVE",
]);

export function fundCodeOf(raw: string): string {
  const s = raw.trim().toUpperCase().replace(/\.TEFAS$/i, "");
  if (s.includes("/")) return s.split("/")[0] ?? s;
  const internal = toInternalSymbol(s);
  return splitInternal(internal.includes("/") ? internal : `${internal}/TRY`).base;
}

export function isTefasSymbol(raw: string): boolean {
  const s = raw.trim().toUpperCase();
  if (s.endsWith(".TEFAS") || s.includes(".TEFAS/")) return true;
  if (isBistSymbol(s)) return false;
  const code = fundCodeOf(s);
  if (CRYPTO_BASE.has(code)) return false;
  if (TEFAS_FUNDS.some((f) => f.code === code)) return true;
  if (BIST_STOCKS.some((s) => s.ticker.startsWith(code) && s.ticker !== code)) return false;
  const { quote } = splitInternal(s.includes("/") ? s : `${code}/TRY`);
  return quote === "TRY" && /^[A-Z0-9]{3}$/.test(code);
}

export function toTefasSymbol(raw: string): string {
  return `${fundCodeOf(raw)}/TRY`;
}
