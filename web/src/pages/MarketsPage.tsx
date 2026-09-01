import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { PriceCell } from "../components/PriceCell";
import { formatPct, formatPrice, pnlClass, providerLabel, timeAgo } from "../lib/format";
import type { Ticker } from "@portfolio/shared";
import { usePriceStore } from "../stores/app";

function Table({ rows }: { rows: Ticker[] }) {
  return (
    <div className="panel rounded-2xl overflow-hidden">
      <table className="w-full text-sm">
        <thead className="text-[11px] uppercase tracking-wider text-mute bg-white/[0.02]">
          <tr>
            {["Sembol", "Bid", "Ask", "Last", "24s", "High", "Low", "Hacim"].map((h) => (
              <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.symbol} className="border-t border-white/[0.05] hover:bg-white/[0.03] transition-colors">
              <td className="px-4 py-2.5 font-medium">
                {t.symbol}
                <div className="text-[11px] text-mute font-normal">
                  {providerLabel(t.provider)}
                  {t.timestamp ? ` · ${timeAgo(t.timestamp)}` : ""}
                </div>
              </td>
              <td className="px-4 py-2.5 num">{formatPrice(t.symbol, t.bid)}</td>
              <td className="px-4 py-2.5 num">{formatPrice(t.symbol, t.ask)}</td>
              <td className="px-4 py-2.5"><PriceCell symbol={t.symbol} fallback={t.last} /></td>
              <td className={`px-4 py-2.5 num ${pnlClass(t.change24h)}`}>{formatPct(t.change24h)}</td>
              <td className="px-4 py-2.5 num">{formatPrice(t.symbol, t.high24h)}</td>
              <td className="px-4 py-2.5 num">{formatPrice(t.symbol, t.low24h)}</td>
              <td className="px-4 py-2.5 num">{t.volume24h.toLocaleString("tr-TR")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MarketsPage() {
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const live = usePriceStore((s) => s.prices);

  useEffect(() => {
    const load = () =>
      void api<{ tickers: Ticker[] }>("/api/markets").then((r) => {
        setTickers(r.tickers);
        r.tickers.forEach((t) => usePriceStore.getState().setTicker(t));
      });
    load();
    const id = setInterval(load, 20_000);
    return () => clearInterval(id);
  }, []);

  const { crypto, bist, tefas } = useMemo(() => {
    const bySymbol = new Map<string, Ticker>();
    for (const t of tickers) bySymbol.set(t.symbol, live[t.symbol] ?? t);
    for (const t of Object.values(live)) {
      if (t.provider === "bist" || t.provider === "tefas") bySymbol.set(t.symbol, t);
    }
    const rows = [...bySymbol.values()];
    return {
      crypto: rows.filter((t) => t.provider !== "bist" && t.provider !== "tefas"),
      bist: rows.filter((t) => t.provider === "bist"),
      tefas: rows.filter((t) => t.provider === "tefas"),
    };
  }, [tickers, live]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="display text-2xl font-bold">Piyasalar</h1>
        <p className="text-xs text-mute mt-1">
          {crypto.length + bist.length + tefas.length} sembol · fiyatlar canlı ticker ile güncellenir
        </p>
      </div>
      <section className="space-y-2">
        <h2 className="text-sm font-medium text-mute">Kripto</h2>
        <Table rows={crypto} />
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-medium text-mute">Borsa İstanbul</h2>
        <p className="text-[11px] text-mute">
          Gecikmeli son fiyat (Sabah canlı borsa, tek istekte tüm hisse). Kapanış/OHLC: İş Yatırım.
          Yahoo yalnızca seans overlay. VERDA canlı kitap değildir.
        </p>
        {bist.length ? <Table rows={bist} /> : <div className="text-xs text-mute">BIST fiyatları yükleniyor…</div>}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-medium text-mute">TEFAS Fonlar</h2>
        <p className="text-[11px] text-mute">
          Günlük pay fiyatı (NAV) tefas.gov.tr. Bugünün 0 basımı atlanır; son açıklanan fiyat kullanılır.
        </p>
        {tefas.length ? <Table rows={tefas} /> : <div className="text-xs text-mute">Fon fiyatları yükleniyor…</div>}
      </section>
    </div>
  );
}
