import { isBistSymbol } from "../providers/bist/symbols.js";
import { isTefasSymbol } from "../providers/tefas/symbols.js";

const CANONICAL = new Set(["tefas", "bist", "coingecko", "manual"]);

export function resolvePositionBook(source: string, symbol: string) {
  const raw = source.trim();
  const key = raw.toLowerCase();
  const provider = CANONICAL.has(key) ? key : raw || "manual";
  const market =
    provider === "tefas" || isTefasSymbol(symbol)
      ? "tefas"
      : provider === "bist" || isBistSymbol(symbol)
        ? "bist"
        : undefined;
  return { provider, market };
}
