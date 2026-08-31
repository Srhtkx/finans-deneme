import { useMemo, useState } from "react";
import { api } from "../lib/api";
import { formatMoney, formatPct, formatPrice, pnlClass, providerLabel } from "../lib/format";
import type { PositionRow } from "../stores/app";
import { useTicker } from "../stores/app";

interface Props {
  position: PositionRow;
  currency: string;
  onClose: () => void;
  onDone: () => void;
}

export function ClosePositionModal({ position: p, currency, onClose, onDone }: Props) {
  const ticker = useTicker(p.symbol, p.provider);
  const market = ticker?.last || p.currentPrice || p.averageEntryPrice;
  const [exitPrice, setExitPrice] = useState(market);
  const [quantity, setQuantity] = useState(p.quantity);
  const [commission, setCommission] = useState(0);
  const [tax, setTax] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const preview = useMemo(() => {
    const qty = Number(quantity);
    const exit = Number(exitPrice);
    const fee = Math.max(0, Number(commission) || 0);
    const stopaj = Math.max(0, Number(tax) || 0);
    if (!(qty > 0) || !(exit > 0)) return null;
    const long = p.side !== "SHORT";
    const pnlQuote = long ? (exit - p.averageEntryPrice) * qty : (p.averageEntryPrice - exit) * qty;
    const investedQuote = p.averageEntryPrice * qty;
    const scale = p.investedBase && p.quantity ? p.investedBase / (p.averageEntryPrice * p.quantity || 1) : 1;
    const grossBase = pnlQuote * scale;
    const netBase = grossBase - fee - stopaj;
    const pct = investedQuote * scale ? (netBase / (investedQuote * scale)) * 100 : 0;
    return { grossBase, netBase, fee, stopaj, pct };
  }, [quantity, exitPrice, commission, tax, p]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <form
        className="w-full max-w-md rounded-2xl border border-line bg-ink-900 p-5 space-y-3 max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setErr("");
          setBusy(true);
          try {
            await api(`/api/positions/${p.id}/close`, {
              method: "POST",
              body: JSON.stringify({
                exitPrice: Number(exitPrice),
                quantity: Number(quantity),
                commission: Math.max(0, Number(commission) || 0),
                tax: Math.max(0, Number(tax) || 0),
              }),
            });
            onDone();
            onClose();
          } catch (e2) {
            setErr((e2 as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="font-medium">Pozisyon sat / kapat</h2>
        <p className="text-xs text-mute">
          {providerLabel(p.provider)} · {p.symbol} · {p.side}
        </p>
        <div className="rounded-lg border border-line bg-ink-850 px-3 py-2 text-sm flex justify-between">
          <span className="text-mute">Açık miktar</span>
          <span className="num">{p.quantity} {p.asset}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-mute">
            Satış miktarı
            <input
              type="number"
              step="any"
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={quantity}
              max={p.quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </label>
          <label className="block text-xs text-mute">
            Satış fiyatı
            <input
              type="number"
              step="any"
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={exitPrice}
              onChange={(e) => setExitPrice(Number(e.target.value))}
            />
          </label>
        </div>
        <button
          type="button"
          className="text-xs text-accent"
          onClick={() => {
            setQuantity(p.quantity);
            setExitPrice(ticker?.last || p.currentPrice || p.averageEntryPrice);
          }}
        >
          Tümünü piyasa fiyatından sat ({formatPrice(p.symbol, market)})
        </button>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-mute">
            Komisyon ({currency})
            <input
              type="number"
              step="any"
              min={0}
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={commission}
              onChange={(e) => setCommission(Number(e.target.value))}
            />
          </label>
          <label className="block text-xs text-mute">
            Vergi / stopaj ({currency})
            <input
              type="number"
              step="any"
              min={0}
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={tax}
              onChange={(e) => setTax(Number(e.target.value))}
            />
          </label>
        </div>
        {preview && (
          <div className="rounded-lg border border-line px-3 py-2 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-mute">Brüt kâr / zarar</span>
              <span className={`num ${pnlClass(preview.grossBase)}`}>{formatMoney(preview.grossBase, currency, 0)}</span>
            </div>
            {(preview.fee > 0 || preview.stopaj > 0) && (
              <>
                {preview.fee > 0 && (
                  <div className="flex justify-between text-mute">
                    <span>Komisyon</span>
                    <span className="num">−{formatMoney(preview.fee, currency, 0)}</span>
                  </div>
                )}
                {preview.stopaj > 0 && (
                  <div className="flex justify-between text-mute">
                    <span>Vergi / stopaj</span>
                    <span className="num">−{formatMoney(preview.stopaj, currency, 0)}</span>
                  </div>
                )}
              </>
            )}
            <div className="flex justify-between border-t border-line/60 pt-1">
              <span className="text-mute">Net kâr / zarar</span>
              <span className={`num ${pnlClass(preview.netBase)}`}>{formatMoney(preview.netBase, currency, 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-mute">Getiri</span>
              <span className={`num ${pnlClass(preview.pct)}`}>{formatPct(preview.pct)}</span>
            </div>
          </div>
        )}
        {err && <div className="text-xs text-loss">{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="text-sm text-mute" onClick={onClose}>Vazgeç</button>
          <button disabled={busy} className="rounded-lg bg-accent/20 text-accent px-4 py-2 text-sm">
            {busy ? "Satılıyor…" : "Satışı onayla"}
          </button>
        </div>
      </form>
    </div>
  );
}
