import { HttpError } from "../../lib/retry.js";
import { rateLimiters } from "../../lib/rateLimiter.js";
import { priceCache } from "../../services/priceCache.js";
import { fundCodeOf, TEFAS_FUNDS } from "./symbols.js";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const ROOT = "https://www.tefas.gov.tr";

export interface TefasBar {
  date: string;
  price: number;
  name: string;
  time: number;
}

export interface TefasFundMeta {
  code: string;
  name: string;
  kind: string;
  tefas: boolean;
  last?: number;
}

interface TefasBody {
  errorMessage?: string | null;
  resultList?: Array<Record<string, string | number | boolean | null>>;
}

let fundCache: { at: number; rows: TefasFundMeta[] } | null = null;
const FUND_TTL_MS = 6 * 60 * 60 * 1000;
const BAR_TTL_MS = 45 * 60 * 1000;
const barCache = new Map<string, { at: number; bars: TefasBar[] }>();

function parseIsoDate(s: string): number {
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return Date.now();
  return Date.UTC(y, m - 1, d, 18, 0, 0);
}

async function tefasPost(path: string, payload: Record<string, unknown>): Promise<TefasBody> {
  await rateLimiters.tefas.acquire(1);
  const res = await fetch(`${ROOT}${path}`, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/json",
      Origin: ROOT,
      Referer: `${ROOT}/`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new HttpError(res.status, `TEFAS ${res.status}`);
  return (await res.json()) as TefasBody;
}

function periodOf(months: number) {
  return months <= 1 ? 1 : months <= 3 ? 3 : months <= 6 ? 6 : months <= 12 ? 12 : 36;
}

export function cachedTefasNav(raw: string): number | undefined {
  const code = fundCodeOf(raw);
  const fromPrice = priceCache.get(`${code}/TRY`, "tefas") ?? priceCache.get(`${code}/TRY`);
  if (fromPrice?.last) return fromPrice.last;
  for (const [key, hit] of barCache) {
    if (!key.startsWith(`${code}:`) || !hit.bars.length) continue;
    const last = hit.bars[hit.bars.length - 1]?.price;
    if (last && last > 0) return last;
  }
  return undefined;
}

export async function fetchTefasBars(raw: string, months = 3): Promise<TefasBar[]> {
  const code = fundCodeOf(raw);
  const period = periodOf(months);
  const key = `${code}:${period}`;
  const hit = barCache.get(key);
  if (hit && Date.now() - hit.at < BAR_TTL_MS) return hit.bars;
  const json = await tefasPost("/api/funds/fonFiyatBilgiGetir", {
    fonKodu: code,
    dil: "TR",
    periyod: period,
  });
  const rows = json.resultList ?? [];
  if (!rows.length) throw new Error(json.errorMessage ?? `TEFAS empty for ${code}`);
  const bars = rows
    .map((row) => {
      const date = String(row.tarih ?? "");
      const price = Number(row.fiyat ?? 0);
      return {
        date,
        price,
        name: String(row.fonUnvan ?? code),
        time: parseIsoDate(date),
      };
    })
    .filter((b) => b.price > 0)
    .sort((a, b) => a.time - b.time);
  barCache.set(key, { at: Date.now(), bars });
  return bars;
}

function withNav(f: TefasFundMeta): TefasFundMeta {
  const last = cachedTefasNav(f.code);
  return last ? { ...f, last } : f;
}

function featured(all?: TefasFundMeta[]): TefasFundMeta[] {
  const byCode = new Map((all ?? []).map((f) => [f.code, f]));
  return TEFAS_FUNDS.map((f) =>
    withNav(byCode.get(f.code) ?? { code: f.code, name: f.name, kind: "Yatırım Fonu", tefas: true }),
  );
}

export async function listTefasFunds(): Promise<TefasFundMeta[]> {
  if (fundCache && Date.now() - fundCache.at < FUND_TTL_MS) return fundCache.rows;
  const json = await tefasPost("/api/funds/fonGetiriBazliBilgiGetir", {
    dil: "TR",
    fonTipi: "YAT",
    kurucuKodu: null,
    sfonTurKod: null,
    fonTurAciklama: null,
    islem: 1,
    fonTurKod: null,
    fonGrubu: null,
    donemGetiri1a: "1",
    donemGetiri3a: "1",
    donemGetiri6a: "1",
    donemGetiri1y: "1",
    donemGetiriyb: "1",
    donemGetiri3y: "1",
    donemGetiri5y: "1",
    basTarih: null,
    bitTarih: null,
    calismaTipi: 2,
    getiriOrani: "1",
  });
  const rows = (json.resultList ?? [])
    .map((row) => ({
      code: String(row.fonKodu ?? "").toUpperCase(),
      name: String(row.fonUnvan ?? ""),
      kind: String(row.fonTurAciklama ?? "Yatırım Fonu"),
      tefas: Boolean(row.tefasDurum),
    }))
    .filter((f) => f.code.length === 3);
  fundCache = { at: Date.now(), rows };
  return rows;
}

export function searchTefasFundsSync(q: string, limit = 25): TefasFundMeta[] | null {
  const needle = q.trim().toUpperCase();
  const cached = fundCache && Date.now() - fundCache.at < FUND_TTL_MS ? fundCache.rows : null;
  if (!needle) return featured(cached ?? undefined);
  if (!cached) return null;
  return cached
    .filter((f) => f.code.includes(needle) || f.name.toUpperCase().includes(needle))
    .slice(0, limit)
    .map(withNav);
}

export async function searchTefasFunds(q: string, limit = 25): Promise<TefasFundMeta[]> {
  const instant = searchTefasFundsSync(q, limit);
  if (instant) {
    if (!fundCache) void listTefasFunds().catch(() => undefined);
    return instant;
  }
  try {
    const all = await listTefasFunds();
    const needle = q.trim().toUpperCase();
    return all
      .filter((f) => f.code.includes(needle) || f.name.toUpperCase().includes(needle))
      .slice(0, limit)
      .map(withNav);
  } catch {
    const needle = q.trim().toUpperCase();
    return featured().filter((f) => !needle || f.code.includes(needle) || f.name.toUpperCase().includes(needle));
  }
}

export function warmupTefasDirectory() {
  return listTefasFunds().catch(() => undefined);
}
