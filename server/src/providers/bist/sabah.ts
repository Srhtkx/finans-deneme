import { toYahooBistSymbol } from "./symbols.js";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const URL = "https://www.sabah.com.tr/json/canli-borsa-verileri";
const TTL_MS = 15_000;

export interface SabahQuote {
  code: string;
  last: number;
  changePct: number;
  timeHm: string;
  timestamp: number;
}

let cache: { at: number; byCode: Map<string, SabahQuote> } | null = null;

function num(raw: string): number {
  return Number(String(raw).trim().replace(",", "."));
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseSabahBody(raw: string): Map<string, SabahQuote> {
  const m = raw.match(/"data"\s*:\s*"([\s\S]*?)"\s*}/);
  if (!m) return new Map();
  const payload = m[1];
  const chunks = payload.split("~");
  const meta = (chunks[0] ?? "").split("|").map((s) => s.trim());
  const year = Number(meta[0]) || new Date().getFullYear();
  const month = Number(meta[1]) || 1;
  const day = Number(meta[2]) || 1;
  const out = new Map<string, SabahQuote>();
  for (const chunk of chunks.slice(1)) {
    const f = chunk.split("|");
    const code = (f[0] ?? "").trim().toUpperCase();
    const last = num(f[1] ?? "");
    if (!code || !(last > 0)) continue;
    const timeHm = (f[3] ?? "").trim() || `${pad(Number(meta[3]) || 0)}:${pad(Number(meta[4]) || 0)}`;
    const [hh, mm] = timeHm.split(":").map(Number);
    const timestamp = Date.parse(
      `${year}-${pad(month)}-${pad(day)}T${pad(hh || 0)}:${pad(mm || 0)}:00+03:00`,
    );
    out.set(code, {
      code,
      last,
      changePct: num(f[2] ?? "0"),
      timeHm,
      timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
    });
  }
  return out;
}

export function sabahCode(internal: string): string {
  return toYahooBistSymbol(internal).replace(/\.IS$/i, "");
}

export async function refreshSabahQuotes(force = false): Promise<Map<string, SabahQuote>> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.byCode;
  const res = await fetch(URL, {
    headers: { "User-Agent": UA, Accept: "*/*", Referer: "https://www.sabah.com.tr/finans/borsa" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Sabah BIST ${res.status}`);
  const byCode = parseSabahBody(await res.text());
  if (!byCode.size) throw new Error("Sabah BIST empty");
  cache = { at: Date.now(), byCode };
  return byCode;
}

export async function getSabahQuote(internal: string): Promise<SabahQuote | null> {
  try {
    const map = await refreshSabahQuotes();
    return map.get(sabahCode(internal)) ?? null;
  } catch {
    return cache?.byCode.get(sabahCode(internal)) ?? null;
  }
}
