import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { usePortfolioStore } from "../stores/app";

interface Props {
  onClose: () => void;
  onCreated: () => void;
  books?: string[];
  defaultBook?: string;
}

interface BistStock {
  ticker: string;
  name: string;
  symbol: string;
}

interface TefasFund {
  code: string;
  name: string;
  kind: string;
  last?: number;
}

type Mode = "bist" | "tefas" | "manual";

export function AddPositionModal({ onClose, onCreated, books = [], defaultBook }: Props) {
  const fxTry = usePortfolioStore((s) => s.data?.summary.fx?.TRY ?? s.data?.summary.fxTry ?? 0);
  const startManual = Boolean(defaultBook && !["tefas", "bist"].includes(defaultBook));
  const [mode, setMode] = useState<Mode>(startManual ? "manual" : "tefas");
  const [stocks, setStocks] = useState<BistStock[]>([]);
  const [funds, setFunds] = useState<TefasFund[]>([]);
  const [fundQ, setFundQ] = useState("");
  const [selectedFund, setSelectedFund] = useState<TefasFund | null>(null);
  const [entryFx, setEntryFx] = useState<number | "">("");
  const [form, setForm] = useState({
    asset: startManual ? "BTC" : "",
    quoteAsset: startManual ? "USDT" : "TRY",
    quantity: startManual ? 0.1 : 100,
    averageEntryPrice: startManual ? 100000 : 0,
    source: defaultBook || books[0] || "manual",
    positionType: startManual ? "MANUAL" : "LONG",
    side: "LONG",
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api<{ stocks: BistStock[] }>("/api/markets/bist/symbols").then((r) => setStocks(r.stocks));
  }, []);

  useEffect(() => {
    if (mode !== "tefas") return;
    const delay = fundQ.trim() ? 120 : 0;
    const t = setTimeout(() => {
      void api<{ funds: TefasFund[] }>(`/api/markets/tefas/funds?q=${encodeURIComponent(fundQ)}`).then((r) => {
        setFunds(r.funds);
        const typed = fundQ.trim().toUpperCase();
        const exact = r.funds.find((f) => f.code === typed);
        if (exact) applyFund(exact);
      });
    }, delay);
    return () => clearTimeout(t);
  }, [fundQ, mode]);

  function applyFund(f: TefasFund) {
    setSelectedFund(f);
    setForm((prev) => ({
      ...prev,
      asset: f.code,
      quoteAsset: "TRY",
      averageEntryPrice: f.last && f.last > 0 ? f.last : prev.averageEntryPrice,
    }));
  }

  function pickFund(f: TefasFund) {
    applyFund(f);
    if (f.last && f.last > 0) return;
    void api<{ last: number }>(`/api/markets/${encodeURIComponent(`${f.code}/TRY`)}/ticker`)
      .then((t) => {
        if (t.last > 0) setForm((prev) => (prev.asset === f.code ? { ...prev, averageEntryPrice: t.last } : prev));
      })
      .catch(() => undefined);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setErr("");
    if (next === "bist") {
      setSelectedFund(null);
      setForm((prev) => ({ ...prev, asset: "THYAO", quoteAsset: "TRY", positionType: "LONG", side: "LONG", quantity: 10, averageEntryPrice: 300, source: prev.source || defaultBook || "bist" }));
    } else if (next === "tefas") {
      setSelectedFund(null);
      setFundQ("");
      setForm((prev) => ({ ...prev, asset: "", quoteAsset: "TRY", positionType: "LONG", side: "LONG", quantity: 100, averageEntryPrice: 0, source: prev.source || defaultBook || "tefas" }));
    } else {
      setSelectedFund(null);
      setForm((prev) => ({ ...prev, asset: "BTC", quoteAsset: "USDT", positionType: "MANUAL", side: "LONG", quantity: 0.1, averageEntryPrice: 100000, source: prev.source || defaultBook || books[0] || "manual" }));
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <form
        className="w-full max-w-md rounded-2xl border border-line bg-ink-900 p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setErr("");
          const typed = fundQ.trim().toUpperCase();
          const picked =
            selectedFund ??
            funds.find((f) => f.code === typed) ??
            (mode === "tefas" && /^[A-Z0-9]{3}$/.test(typed) ? { code: typed, name: typed, kind: "" } : null);
          if (mode === "tefas" && !picked) {
            setErr("Listeden bir fon seç veya 3 harfli kod yaz.");
            return;
          }
          if (!form.source.trim()) {
            setErr("Portföy adı yaz. Örn. MİDAS KRİPTO");
            return;
          }
          const price = Number(form.averageEntryPrice) || selectedFund?.last || 0;
          if (price <= 0) {
            setErr("Alış fiyatı 0 olamaz. Fon seç veya fiyatı elle yaz.");
            return;
          }
          setBusy(true);
          try {
            await api("/api/positions/manual", {
              method: "POST",
              body: JSON.stringify({
                ...form,
                asset: mode === "tefas" ? picked!.code : form.asset,
                source: form.source.trim() || (mode === "tefas" ? "tefas" : mode === "bist" ? "bist" : "manual"),
                quoteAsset: mode === "tefas" || mode === "bist" ? "TRY" : form.quoteAsset,
                quantity: Number(form.quantity),
                averageEntryPrice: price,
                ...(Number(entryFx) > 0 ? { entryFxTry: Number(entryFx) } : {}),
              }),
            });
            onCreated();
            onClose();
          } catch (e2) {
            setErr((e2 as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="font-medium">Pozisyon ekle</h2>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-ink-800 p-1">
          {([
            ["tefas", "Fon"],
            ["bist", "BIST"],
            ["manual", "Manuel"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rounded-md px-2 py-1.5 text-sm ${mode === id ? "bg-accent/20 text-accent" : "text-mute"}`}
              onClick={() => switchMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "tefas" && <p className="text-xs text-mute">Fon başka bir portföye eklenince mevcut portföydeki varlık durur.</p>}
        {mode === "bist" && <p className="text-xs text-mute">BIST hisseleri TRY cinsinden fiyatlanır. Portföy adını aşağıdan seç.</p>}
        {mode === "manual" && <p className="text-xs text-mute">Aynı varlık farklı portföylerde ayrı durur; biri diğerinden silinmez.</p>}

        <label className="block text-xs text-mute">
          Portföy
          <input
            list="portfolio-books"
            className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
            placeholder="Örn. MİDAS KRİPTO, OKX"
            value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })}
          />
          <datalist id="portfolio-books">
            {books.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </label>

        {mode === "bist" && (
          <label className="block text-xs text-mute">
            Hisse
            <select
              className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
              value={form.asset}
              onChange={(e) => setForm({ ...form, asset: e.target.value, quoteAsset: "TRY" })}
            >
              {(stocks.length ? stocks : [{ ticker: "THYAO", name: "Türk Hava Yolları", symbol: "THYAO/TRY" }]).map((s) => (
                <option key={s.ticker} value={s.ticker}>
                  {s.ticker} — {s.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === "tefas" && (
          <div className="space-y-2">
            <label className="block text-xs text-mute">
              Fon ara
              <input
                className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
                placeholder="Kod veya ad (AFO, altın, teknoloji…)"
                value={fundQ}
                onChange={(e) => setFundQ(e.target.value)}
              />
            </label>
            {selectedFund && (
              <div className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm">
                Seçili: <span className="font-medium">{selectedFund.code}</span>
                <span className="text-mute"> — {selectedFund.name}</span>
              </div>
            )}
            <div className="max-h-40 overflow-auto rounded-lg border border-line divide-y divide-line/70">
              {funds.slice(0, 12).map((f) => (
                <button
                  key={f.code}
                  type="button"
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-ink-800 ${selectedFund?.code === f.code ? "bg-accent/15 text-accent" : ""}`}
                  onClick={() => pickFund(f)}
                >
                  <span className="font-medium">{f.code}</span>
                  <span className="text-mute"> — {f.name}</span>
                </button>
              ))}
              {!funds.length && <div className="px-3 py-2 text-xs text-mute">Sonuç yok</div>}
            </div>
          </div>
        )}

        {mode === "manual" && (
          <>
            <label className="block text-xs text-mute">
              Varlık
              <input className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white" value={form.asset} onChange={(e) => setForm({ ...form, asset: e.target.value })} />
            </label>
            <label className="block text-xs text-mute">
              Fiyat birimi
              <input className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white" value={form.quoteAsset} onChange={(e) => setForm({ ...form, quoteAsset: e.target.value })} />
            </label>
          </>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-mute">
            {mode === "tefas" ? "Pay adedi" : "Miktar (lot)"}
            <input type="number" step="any" className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
          </label>
          <label className="block text-xs text-mute">
            Alış fiyatı {mode !== "manual" ? "(TRY)" : ""}
            <input type="number" step="any" className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white" value={form.averageEntryPrice} onChange={(e) => setForm({ ...form, averageEntryPrice: Number(e.target.value) })} />
          </label>
        </div>
        {fxTry > 0 && (
          <div className="rounded-lg border border-line bg-ink-850 px-3 py-2 text-xs space-y-2">
            <div className="flex justify-between gap-2">
              <span className="text-mute">Anlık USD / TRY</span>
              <span className="num">₺{fxTry.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</span>
            </div>
            <label className="block text-mute">
              Alım kuru (boş = anlık)
              <input
                type="number"
                step="any"
                className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
                placeholder={String(fxTry.toFixed(2))}
                value={entryFx}
                onChange={(e) => setEntryFx(e.target.value === "" ? "" : Number(e.target.value))}
              />
            </label>
            {Number(form.quantity) > 0 && Number(form.averageEntryPrice) > 0 && (() => {
              const cost = Number(form.quantity) * Number(form.averageEntryPrice);
              const fx = Number(entryFx) > 0 ? Number(entryFx) : fxTry;
              const q = form.quoteAsset.toUpperCase();
              const isTry = mode === "tefas" || mode === "bist" || q === "TRY";
              const isUsd = q === "USDT" || q === "USD" || q === "USDC" || q === "BUSD";
              if (!isTry && !isUsd) return null;
              const usd = isTry ? cost / fx : cost;
              const tryCost = isTry ? cost : cost * fx;
              return (
                <>
                  <div className="flex justify-between gap-2">
                    <span className="text-mute">≈ USD maliyet</span>
                    <span className="num">${usd.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-mute">≈ TRY maliyet</span>
                    <span className="num">₺{tryCost.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}</span>
                  </div>
                </>
              );
            })()}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-mute">
            Tip
            <select className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white" value={form.positionType} onChange={(e) => setForm({ ...form, positionType: e.target.value })}>
              {["MANUAL", "LONG", "SHORT", "SPOT"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-mute">
            Yön
            <select className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white" value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value })}>
              <option>LONG</option>
              <option>SHORT</option>
            </select>
          </label>
        </div>
        {err && <div className="text-xs text-loss">{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="text-sm text-mute" onClick={onClose}>Vazgeç</button>
          <button disabled={busy} className="rounded-lg bg-accent/20 text-accent px-4 py-2 text-sm">
            {busy ? "Ekleniyor…" : "Ekle"}
          </button>
        </div>
      </form>
    </div>
  );
}
