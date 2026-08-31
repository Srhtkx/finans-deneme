import { useMemo, useState } from "react";
import { api } from "../lib/api";
import { providerLabel } from "../lib/format";
import type { PositionRow } from "../stores/app";

interface Props {
  position: PositionRow;
  liveFx: number;
  onClose: () => void;
  onSaved: (p: PositionRow) => void;
}

export function EditPositionModal({ position: p, liveFx, onClose, onSaved }: Props) {
  const quote = (p.quoteAsset || "").toUpperCase();
  const isTry = quote === "TRY";
  const isUsd = quote === "USDT" || quote === "USD" || quote === "USDC" || quote === "BUSD";
  const [quantity, setQuantity] = useState(p.quantity);
  const [averageEntryPrice, setAverageEntryPrice] = useState(p.averageEntryPrice);
  const [entryFxTry, setEntryFxTry] = useState<number | "">(
    p.entryFxTry && p.entryFxTry > 0 ? p.entryFxTry : liveFx > 0 ? liveFx : "",
  );
  const [stopLoss, setStopLoss] = useState<number | "">(p.stopLoss ?? "");
  const [takeProfit, setTakeProfit] = useState<number | "">(p.takeProfit ?? "");
  const [notes, setNotes] = useState(p.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const preview = useMemo(() => {
    const qty = Number(quantity);
    const avg = Number(averageEntryPrice);
    if (!(qty > 0) || !(avg > 0)) return null;
    const costQuote = qty * avg;
    const fx = Number(entryFxTry) > 0 ? Number(entryFxTry) : liveFx;
    let usd: number | null = null;
    let tryCost: number | null = null;
    if (isTry && fx > 0) {
      usd = costQuote / fx;
      tryCost = costQuote;
    } else if (isUsd) {
      usd = costQuote;
      tryCost = fx > 0 ? costQuote * fx : null;
    }
    return { costQuote, usd, tryCost, fx };
  }, [quantity, averageEntryPrice, entryFxTry, liveFx, isTry, isUsd]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <form
        className="w-full max-w-md rounded-2xl border border-line bg-ink-900 p-5 space-y-3 max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setErr("");
          const qty = Number(quantity);
          const avg = Number(averageEntryPrice);
          if (!(qty > 0) || !(avg > 0)) {
            setErr("Miktar ve alış fiyatı gerekli");
            return;
          }
          setBusy(true);
          try {
            const body: Record<string, unknown> = {
              quantity: qty,
              averageEntryPrice: avg,
              stopLoss: stopLoss === "" ? null : Number(stopLoss),
              takeProfit: takeProfit === "" ? null : Number(takeProfit),
              notes: notes.trim() || null,
              entryFxTry: Number(entryFxTry) > 0 ? Number(entryFxTry) : liveFx > 0 ? liveFx : undefined,
            };
            const updated = await api<PositionRow>(`/api/positions/${p.id}`, {
              method: "PATCH",
              body: JSON.stringify(body),
            });
            onSaved(updated);
            onClose();
          } catch (e2) {
            setErr((e2 as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="font-medium">Pozisyon düzenle</h2>
        <p className="text-xs text-mute">
          {providerLabel(p.provider)} · {p.symbol} · {p.side}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-mute">
            Miktar ({p.asset})
            <input
              type="number"
              step="any"
              min={0}
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </label>
          <label className="block text-xs text-mute">
            Alış fiyatı ({p.quoteAsset})
            <input
              type="number"
              step="any"
              min={0}
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={averageEntryPrice}
              onChange={(e) => setAverageEntryPrice(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="rounded-lg border border-line bg-ink-850 px-3 py-2 text-xs space-y-2">
          <div className="flex justify-between gap-2">
            <span className="text-mute">Anlık USD / TRY</span>
            <button
              type="button"
              className="num text-accent"
              onClick={() => liveFx > 0 && setEntryFxTry(liveFx)}
            >
              ₺{liveFx > 0 ? liveFx.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "—"} · kullan
            </button>
          </div>
          <label className="block text-mute">
            Alım kuru ($1 = ₺)
            <input
              type="number"
              step="any"
              min={0}
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              placeholder={liveFx > 0 ? String(liveFx.toFixed(2)) : ""}
              value={entryFxTry}
              onChange={(e) => setEntryFxTry(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </label>
          <p className="text-[10px] text-mute">
            Kripto / USDT için: alım anındaki dolar kuru. TRY maliyet buna göre sabitlenir.
          </p>
        </div>

        {preview && (
          <div className="rounded-lg border border-line bg-ink-850 px-3 py-2 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-mute">Maliyet ({p.quoteAsset})</span>
              <span className="num">
                {preview.costQuote.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}
              </span>
            </div>
            {preview.usd != null && (
              <div className="flex justify-between">
                <span className="text-mute">≈ USD maliyet</span>
                <span className="num">${preview.usd.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>
              </div>
            )}
            {preview.tryCost != null && (
              <div className="flex justify-between">
                <span className="text-mute">≈ TRY maliyet</span>
                <span className="num">
                  ₺{preview.tryCost.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-mute">
            Stop loss (opsiyonel)
            <input
              type="number"
              step="any"
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </label>
          <label className="block text-xs text-mute">
            Take profit (opsiyonel)
            <input
              type="number"
              step="any"
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={takeProfit}
              onChange={(e) => setTakeProfit(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </label>
        </div>

        <label className="block text-xs text-mute">
          Not
          <textarea
            rows={2}
            className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white resize-none"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        {err && <div className="text-xs text-loss">{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="text-sm text-mute" onClick={onClose}>
            Vazgeç
          </button>
          <button disabled={busy} className="rounded-lg bg-accent/20 text-accent px-4 py-2 text-sm">
            {busy ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </form>
    </div>
  );
}
