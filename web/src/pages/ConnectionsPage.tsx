import { useEffect, useState } from "react";
import { api } from "../lib/api";

interface ConnPayload {
  connections: {
    id: string;
    provider: string;
    label: string;
    apiKeyMasked: string;
    status: string;
    lastSuccessAt: string | null;
    lastError: string | null;
    permissions: string;
  }[];
  providers: { id: string; name: string; needsPassphrase: boolean; connected: boolean; public?: boolean }[];
  providerStatus?: {
    provider: string;
    status: string;
    lastSuccessAt: string | null;
    lastError: string | null;
    lastMessage: string | null;
  }[];
  mockMode: boolean;
}

export function ConnectionsPage() {
  const [data, setData] = useState<ConnPayload | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ provider: "binance", apiKey: "", apiSecret: "", passphrase: "" });
  const [msg, setMsg] = useState("");

  const load = () => void api<ConnPayload>("/api/connections").then(setData);
  useEffect(() => {
    load();
  }, []);

  if (!data) return <div className="text-mute">Yükleniyor…</div>;

  const statusOf = (id: string) => data.providerStatus?.find((s) => s.provider === id);

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-semibold">Bağlantılar</h1>
        <button className="rounded-lg bg-accent/20 text-accent px-3 py-2 text-sm" onClick={() => setOpen(true)}>
          + Connect Exchange
        </button>
      </div>

      {data.mockMode && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs text-amber-200/90 space-y-1">
          <div className="font-medium text-amber-200">MOCK_MODE açık</div>
          <p>
            Hesap senkronu simüle edilir (API key şart değil). Portföyünü zaten elle girdiğin için bu normal.
            Kripto <span className="text-white">fiyatları</span> yine Binance/OKX public API’den gelir; ağ
            kesilirse mock fiyata düşer.
          </p>
        </div>
      )}

      <div className="space-y-2">
        {data.providers.map((p) => {
          const conn = data.connections.find((c) => c.provider === p.id);
          const mkt = statusOf(p.id);
          const accountOk = conn?.status === "connected";
          const marketOk = p.public ? mkt?.status !== "error" : mkt?.status === "ok";
          const dot =
            p.public || ["binance", "okx", "coingecko"].includes(p.id)
              ? marketOk
                ? "bg-gain"
                : mkt?.status === "error"
                  ? "bg-loss"
                  : "bg-mute"
              : accountOk
                ? "bg-gain"
                : "bg-mute";

          return (
            <div key={p.id} className="rounded-xl border border-line bg-ink-900 px-4 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium">{p.name}</div>
                <div className="text-xs text-mute mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={`h-2 w-2 rounded-full shrink-0 ${dot}`} />
                  {p.public ? (
                    <span>
                      {p.id === "mexc" || p.id === "gate"
                        ? "Kripto yedek fiyat · anahtar gerekmez"
                        : p.id === "bist"
                        ? "Hisse fiyatları · anahtar gerekmez"
                        : p.id === "tefas"
                          ? "Fon fiyatları · anahtar gerekmez"
                          : "Piyasa verisi · anahtar gerekmez"}
                    </span>
                  ) : (
                    <span>
                      Hesap: {accountOk ? "bağlı" : "bağlı değil"}
                      {conn?.apiKeyMasked ? ` · ${conn.apiKeyMasked}` : ""}
                    </span>
                  )}
                  {!p.public && ["binance", "okx"].includes(p.id) && (
                    <span className={marketOk ? "text-gain" : mkt?.status === "error" ? "text-loss" : ""}>
                      · Fiyat API: {marketOk ? "canlı" : mkt?.status === "error" ? "erişilemiyor" : "—"}
                    </span>
                  )}
                  {p.public && mkt?.status === "error" && <span className="text-loss">· fiyat hatası</span>}
                </div>
                {mkt?.status === "error" && mkt.lastError && (
                  <div className="text-xs text-loss mt-1 truncate">{mkt.lastError}</div>
                )}
                {conn?.lastError && <div className="text-xs text-loss mt-1">{conn.lastError}</div>}
              </div>
              {conn && !p.public && (
                <button
                  type="button"
                  className="text-xs text-mute shrink-0"
                  onClick={async () => {
                    await api(`/api/connections/${conn.id}/sync`, { method: "POST" });
                    load();
                  }}
                >
                  Retry
                </button>
              )}
            </div>
          );
        })}
      </div>

      {open && (
        <div className="fixed inset-0 bg-black/60 grid place-items-center p-4">
          <form
            className="w-full max-w-md rounded-2xl border border-line bg-ink-900 p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setMsg("");
              try {
                await api("/api/connections", { method: "POST", body: JSON.stringify(form) });
                setOpen(false);
                load();
              } catch (err) {
                setMsg((err as Error).message);
              }
            }}
          >
            <h2 className="font-medium">Exchange bağla</h2>
            <p className="text-xs text-mute">Sadece gerçek bakiye çekmek için gerekir. Fiyatlar public API’den gelir.</p>
            <label className="block text-xs text-mute">
              Provider
              <select
                className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value })}
              >
                <option value="binance">Binance</option>
                <option value="okx">OKX</option>
              </select>
            </label>
            <label className="block text-xs text-mute">
              API Key
              <input
                className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              />
            </label>
            <label className="block text-xs text-mute">
              API Secret
              <input
                type="password"
                className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
                value={form.apiSecret}
                onChange={(e) => setForm({ ...form, apiSecret: e.target.value })}
              />
            </label>
            {form.provider === "okx" && (
              <label className="block text-xs text-mute">
                Passphrase
                <input
                  className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm text-white"
                  value={form.passphrase}
                  onChange={(e) => setForm({ ...form, passphrase: e.target.value })}
                />
              </label>
            )}
            {msg && <div className="text-xs text-loss">{msg}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" className="text-sm text-mute" onClick={() => setOpen(false)}>
                Vazgeç
              </button>
              <button className="rounded-lg bg-accent/20 text-accent px-4 py-2 text-sm">Kaydet</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
