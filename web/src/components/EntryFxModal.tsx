import { useState } from "react";
import { api } from "../lib/api";
import type { PositionRow } from "../stores/app";

interface Props {
  position: PositionRow;
  liveFx: number;
  onClose: () => void;
  onSaved: (p: PositionRow) => void;
}

export function EntryFxModal({ position: p, liveFx, onClose, onSaved }: Props) {
  const [fx, setFx] = useState(p.entryFxTry && p.entryFxTry > 0 ? p.entryFxTry : liveFx || 0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const costTry = p.quantity * p.averageEntryPrice;
  const usdPreview = fx > 0 && p.quoteAsset?.toUpperCase() === "TRY" ? costTry / fx : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <form
        className="w-full max-w-sm rounded-2xl border border-line bg-ink-900 p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setErr("");
          if (!(Number(fx) > 0)) {
            setErr("Kur 0 olamaz");
            return;
          }
          setBusy(true);
          try {
            const updated = await api<PositionRow>(`/api/positions/${p.id}`, {
              method: "PATCH",
              body: JSON.stringify({ entryFxTry: Number(fx) }),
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
        <h2 className="font-medium">Alım kuru (USD / TRY)</h2>
        <p className="text-xs text-mute">
          {p.asset} · {p.symbol}. Anlık kur ayrı gelir; burası senin alımındaki kur.
        </p>

        <div className="rounded-lg border border-line bg-ink-850 px-3 py-2 text-xs flex justify-between">
          <span className="text-mute">Anlık kur</span>
          <button
            type="button"
            className="num text-accent"
            onClick={() => liveFx > 0 && setFx(liveFx)}
          >
            ₺{liveFx > 0 ? liveFx.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "—"} · kullan
          </button>
        </div>

        <label className="block text-xs text-mute">
          Alım kuru ($1 = ₺)
          <input
            type="number"
            step="any"
            min={0}
            className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
            value={fx}
            onChange={(e) => setFx(Number(e.target.value))}
          />
        </label>

        {usdPreview != null && (
          <div className="text-xs flex justify-between text-mute">
            <span>≈ USD maliyet</span>
            <span className="num text-white">
              ${usdPreview.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </span>
          </div>
        )}

        {err && <div className="text-xs text-loss">{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="text-sm text-mute" onClick={onClose}>Vazgeç</button>
          <button disabled={busy} className="rounded-lg bg-accent/20 text-accent px-4 py-2 text-sm">
            {busy ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </form>
    </div>
  );
}
