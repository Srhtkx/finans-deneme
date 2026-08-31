import { useEffect, useRef, useState } from "react";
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
  const prev = useRef(last);
  const [flash, setFlash] = useState<"" | "up" | "down">("");

  useEffect(() => {
    if (last === prev.current) return;
    setFlash(last > prev.current ? "up" : "down");
    prev.current = last;
    const t = window.setTimeout(() => setFlash(""), 650);
    return () => window.clearTimeout(t);
  }, [last]);

  return (
    <span className={`num px-1 -mx-1 ${pnlClass(change)} ${flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : ""}`} title={symbol}>
      {formatPrice(symbol, last, digits)}
    </span>
  );
}
