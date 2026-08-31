import { useTicker } from "../stores/app";
import { formatPrice, pnlClass } from "../lib/format";

export function PriceCell({
  symbol,
  fallback,
  digits = 2,
  provider,
}: {
  symbol: string;
  fallback: number;
  digits?: number;
  provider?: string;
}) {
  const ticker = useTicker(symbol, provider);
  const last = ticker?.last ?? fallback;
  const change = ticker?.change24h ?? 0;
  return (
    <span className={`num ${pnlClass(change)}`} title={symbol}>
      {formatPrice(symbol, last, digits)}
    </span>
  );
}
