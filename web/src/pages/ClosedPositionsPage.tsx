import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { formatMoney, formatPct, formatPrice, pnlClass, providerLabel } from "../lib/format";

interface ClosedRow {
  id: string;
  provider: string;
  symbol: string;
  asset: string;
  quoteAsset: string;
  side: string;
  quantity: number;
  averageEntryPrice: number;
  exitPrice: number;
  investedBase: number;
  valueBase: number;
  pnlBase: number;
  realizedBase: number;
  commissionBase: number;
  taxBase: number;
  pnlPercent: number;
  closedAt: string;
  openedAt: string;
}

export function ClosedPositionsPage() {
  const [rows, setRows] = useState<ClosedRow[]>([]);
  const [currency, setCurrency] = useState("TRY");
  const [realizedTotal, setRealizedTotal] = useState(0);
  const [taxTotal, setTaxTotal] = useState(0);
  const [commissionTotal, setCommissionTotal] = useState(0);
  const [provider, setProvider] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void api<{
      positions: ClosedRow[];
      realizedTotal: number;
      taxTotal: number;
      commissionTotal: number;
      currency: string;
    }>("/api/positions/closed").then((r) => {
      setRows(r.positions);
      setRealizedTotal(r.realizedTotal);
      setTaxTotal(r.taxTotal ?? 0);
      setCommissionTotal(r.commissionTotal ?? 0);
      setCurrency(r.currency);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function removeOne(p: ClosedRow) {
    if (!confirm(`${p.asset} kapanış kaydını silmek istiyor musun?`)) return;
    setBusy(true);
    try {
      await api(`/api/positions/${p.id}`, { method: "DELETE" });
      load();
    } finally {
      setBusy(false);
    }
  }

  async function removeAll() {
    if (!confirm("Tüm kapanan pozisyon kayıtlarını silmek istiyor musun? Bu işlem geri alınamaz.")) return;
    setBusy(true);
    try {
      await api("/api/positions/closed", { method: "DELETE" });
      load();
    } finally {
      setBusy(false);
    }
  }

  const filtered = useMemo(() => {
    if (!provider) return rows;
    return rows.filter((r) => r.provider === provider);
  }, [rows, provider]);

  const books = useMemo(() => [...new Set(rows.map((r) => r.provider))], [rows]);
  const wins = filtered.filter((r) => r.realizedBase > 0).length;
  const losses = filtered.filter((r) => r.realizedBase < 0).length;
  const filteredTax = filtered.reduce((s, r) => s + (r.taxBase || 0), 0);
  const filteredFee = filtered.reduce((s, r) => s + (r.commissionBase || 0), 0);
  const filteredPnl = filtered.reduce((s, r) => s + r.realizedBase, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="display text-2xl font-bold">Kapanan pozisyonlar</h1>
        <div className="flex items-center gap-3">
          {rows.length > 0 && (
            <button
              type="button"
              disabled={busy}
              className="text-sm text-loss hover:underline disabled:opacity-50"
              onClick={() => void removeAll()}
            >
              Tümünü sil
            </button>
          )}
          <Link to="/positions" className="text-sm text-accent">Açık pozisyonlar</Link>
        </div>
      </div>
      <p className="text-xs text-mute">
        Satışla kapatılan pozisyonların net kâr / zararları, vergi-stopaj ve komisyonları burada tutulur.
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <Card label="Net gerçekleşen" value={formatMoney(provider ? filteredPnl : realizedTotal, currency)} n={provider ? filteredPnl : realizedTotal} />
        <Card label="Toplam vergi / stopaj" value={formatMoney(provider ? filteredTax : taxTotal, currency)} n={(provider ? filteredTax : taxTotal) ? -1 : undefined} />
        <Card label="Toplam komisyon" value={formatMoney(provider ? filteredFee : commissionTotal, currency)} n={(provider ? filteredFee : commissionTotal) ? -1 : undefined} />
        <Card label="Kapanan adet" value={String(filtered.length)} />
        <Card label="Kârlı" value={String(wins)} n={wins || undefined} />
        <Card label="Zararlı" value={String(losses)} n={losses ? -1 : undefined} />
      </div>

      <select className="field !w-auto min-w-[12rem]" value={provider} onChange={(e) => setProvider(e.target.value)}>
        <option value="">Tüm portföyler</option>
        {books.map((b) => (
          <option key={b} value={b}>{providerLabel(b)}</option>
        ))}
      </select>

      <div className="panel rounded-2xl overflow-auto">
        <table className="w-full text-sm min-w-[1100px]">
          <thead className="text-[11px] uppercase tracking-wider text-mute">
            <tr>
              {["Kapanış", "Portföy", "Varlık", "Miktar", "Alış", "Satış", "Komisyon", "Vergi", "Net PnL", "Getiri", ""].map((h) => (
                <th key={h || "actions"} className="px-4 py-3 text-left font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id} className="border-t border-white/[0.05] hover:bg-white/[0.03] transition-colors">
                <td className="px-4 py-2.5 num text-mute">{p.closedAt ? new Date(p.closedAt).toLocaleString("tr-TR") : "—"}</td>
                <td className="px-4 py-2.5 text-mute">{providerLabel(p.provider)}</td>
                <td className="px-4 py-2.5">
                  <div className="font-medium">{p.asset}</div>
                  <div className="text-[11px] text-mute">{p.symbol}</div>
                </td>
                <td className="px-4 py-2.5 num">{p.quantity} {p.asset}</td>
                <td className="px-4 py-2.5 num">{formatPrice(p.symbol, p.averageEntryPrice)}</td>
                <td className="px-4 py-2.5 num">{formatPrice(p.symbol, p.exitPrice)}</td>
                <td className="px-4 py-2.5 num text-mute">{formatMoney(p.commissionBase || 0, currency, 0)}</td>
                <td className="px-4 py-2.5 num text-mute">{formatMoney(p.taxBase || 0, currency, 0)}</td>
                <td className={`px-4 py-2.5 num ${pnlClass(p.realizedBase)}`}>{formatMoney(p.realizedBase, currency, 0)}</td>
                <td className={`px-4 py-2.5 num ${pnlClass(p.pnlPercent)}`}>{formatPct(p.pnlPercent)}</td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    disabled={busy}
                    className="text-xs text-loss hover:underline disabled:opacity-50"
                    onClick={() => void removeOne(p)}
                  >
                    Sil
                  </button>
                </td>
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-mute text-sm">Henüz kapatılan pozisyon yok. Açık pozisyonda “Sat” kullan.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Card({ label, value, n }: { label: string; value: string; n?: number }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-900/80 p-4">
      <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`mt-1 text-lg num ${n != null ? pnlClass(n) : ""}`}>{value}</div>
    </div>
  );
}
