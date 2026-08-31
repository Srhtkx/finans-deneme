import { useState } from "react";
import { api } from "../lib/api";
import { providerLabel } from "../lib/format";

interface Props {
  currency: string;
  providers: string[];
  defaultProvider?: string;
  initialAmount?: number;
  onClose: () => void;
  onSaved: () => void;
}

export function CashBalanceModal({
  currency,
  providers,
  defaultProvider,
  initialAmount = 0,
  onClose,
  onSaved,
}: Props) {
  const [provider, setProvider] = useState(defaultProvider || providers[0] || "Nakit");
  const [custom, setCustom] = useState(!defaultProvider && !providers.length);
  const [amount, setAmount] = useState(initialAmount);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <form
        className="w-full max-w-md rounded-2xl border border-line bg-ink-900 p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setErr("");
          setBusy(true);
          try {
            const book = provider.trim();
            if (!book) throw new Error("Portföy / hesap adı gerekli");
            const value = Math.max(0, Number(amount) || 0);
            if (value === 0) {
              await api(`/api/cash?provider=${encodeURIComponent(book)}`, { method: "DELETE" });
            } else {
              await api("/api/cash", {
                method: "PUT",
                body: JSON.stringify({ provider: book, amount: value }),
              });
            }
            onSaved();
            onClose();
          } catch (e2) {
            setErr((e2 as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="font-medium">Nakit bakiye</h2>
        <p className="text-xs text-mute">Hesaptaki serbest nakiti ({currency}) yaz. 0 kaydedersen silinir.</p>

        {custom || !providers.length ? (
          <label className="block text-xs text-mute">
            Portföy / hesap
            <input
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              placeholder="Örn. MİDAS, GARANTİ"
            />
          </label>
        ) : (
          <label className="block text-xs text-mute">
            Portföy / hesap
            <select
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={provider}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setCustom(true);
                  setProvider("");
                } else setProvider(e.target.value);
              }}
            >
              {providers.map((p) => (
                <option key={p} value={p}>{providerLabel(p)}</option>
              ))}
              <option value="__new__">+ Yeni hesap</option>
            </select>
          </label>
        )}

        <label className="block text-xs text-mute">
          Nakit tutar ({currency})
          <input
            type="number"
            step="any"
            min={0}
            className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
          />
        </label>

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
