import { HttpError } from "../../lib/retry.js";
import { rateLimiters } from "../../lib/rateLimiter.js";
import { toYahooBistSymbol } from "./symbols.js";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const ROOT = "https://www.isyatirim.com.tr/_layouts/15/Isyatirim.Website/Common/Data.aspx/HisseTekil";

export interface IsBar {
  date: string;
  close: number;
  high: number;
  low: number;
  volume: number;
  time: number;
}

interface IsPayload {
  ok?: boolean;
  value?: Array<Record<string, string | number>>;
  errorDescription?: string;
}

function istanbulYmd(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(d);
  const day = parts.find((p) => p.type === "day")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const year = parts.find((p) => p.type === "year")?.value;
  return `${day}-${month}-${year}`;
}

function parseIsDate(s: string): number {
  const [dd, mm, yyyy] = s.split("-").map(Number);
  if (!dd || !mm || !yyyy) return Date.now();
  // BIST regular session close ~18:10 Europe/Istanbul (UTC+3)
  return Date.UTC(yyyy, mm - 1, dd, 15, 10, 0);
}

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 86_400_000);
}

export async function fetchIsBars(internalOrYahoo: string, lookbackDays = 40): Promise<IsBar[]> {
  const yahoo = toYahooBistSymbol(internalOrYahoo);
  const ticker = yahoo.replace(/\.IS$/i, "");
  await rateLimiters.bist.acquire(1);
  const start = istanbulYmd(daysAgo(lookbackDays));
  const end = istanbulYmd(new Date());
  const url = `${ROOT}?hisse=${encodeURIComponent(ticker)}&startdate=${start}&enddate=${end}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      Referer: "https://www.isyatirim.com.tr/tr-tr/analiz/hisse/Sayfalar/Tarihsel-Fiyat-Bilgileri.aspx",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new HttpError(res.status, `İş Yatırım ${res.status}`);
  const json = (await res.json()) as IsPayload;
  if (!json.ok || !json.value?.length) {
    throw new Error(json.errorDescription ?? `İş Yatırım empty for ${ticker}`);
  }
  return json.value
    .map((row) => {
      const date = String(row.HGDG_TARIH ?? "");
      const close = Number(row.HGDG_KAPANIS ?? 0);
      return {
        date,
        close,
        high: Number(row.HGDG_MAX ?? close),
        low: Number(row.HGDG_MIN ?? close),
        volume: Number(row.HGDG_HACIM ?? 0),
        time: parseIsDate(date),
      };
    })
    .filter((b) => b.close > 0)
    .sort((a, b) => a.time - b.time);
}
