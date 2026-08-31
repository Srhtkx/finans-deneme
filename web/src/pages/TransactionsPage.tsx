import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { formatPrice, providerLabel } from "../lib/format";

interface Tx {
  id: string;
  executedAt: string;
  provider: string;
  asset: string;
  symbol: string | null;
  type: string;
  side: string | null;
  quantity: number;
  price: number;
  fee: number;
  feeAsset: string | null;
  total: number;
}

export function TransactionsPage() {
  const [rows, setRows] = useState<Tx[]>([]);
  const [books, setBooks] = useState<string[]>([]);
  const [provider, setProvider] = useState("");
  const [asset, setAsset] = useState("");
  const [type, setType] = useState("");

  useEffect(() => {
    const q = new URLSearchParams();
    if (provider) q.set("provider", provider);
    if (asset) q.set("asset", asset);
    if (type) q.set("type", type);
    void api<{ transactions: Tx[]; books: string[] }>(`/api/transactions?${q}`).then((r) => {
      setRows(r.transactions);
      setBooks(r.books ?? []);
    });
  }, [provider, asset, type]);

  const groups = useMemo(() => {
    const map = new Map<string, Tx[]>();
    for (const t of rows) {
      const list = map.get(t.provider) ?? [];
      list.push(t);
      map.set(t.provider, list);
    }
    return [...map.entries()].map(([book, list]) => ({ book, list }));
  }, [rows]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">İşlemler</h1>
      <p className="text-xs text-mute">Pozisyon ekleme ve silme alış/satış olarak burada görünür. Portföylere göre ayrı listelenir.</p>
      <div className="flex flex-wrap gap-2">
        <select className="bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm" value={provider} onChange={(e) => setProvider(e.target.value)}>
          <option value="">Tüm portföyler</option>
          {books.map((b) => (
            <option key={b} value={b}>{providerLabel(b)}</option>
          ))}
        </select>
        <input className="bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm" placeholder="Varlık" value={asset} onChange={(e) => setAsset(e.target.value)} />
        <select className="bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Tüm tipler</option>
          {["BUY", "SELL", "DEPOSIT", "WITHDRAWAL", "FEE"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      {!rows.length && <div className="rounded-2xl border border-line bg-ink-900 px-4 py-8 text-center text-sm text-mute">İşlem yok</div>}
      {groups.map((g) => (
        <section key={g.book} className="rounded-2xl border border-line bg-ink-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-line flex justify-between text-sm">
            <span className="font-medium">{providerLabel(g.book)}</span>
            <span className="text-mute">{g.list.length} işlem</span>
          </div>
          <div className="overflow-auto">
            <table className="w-full text-sm min-w-[880px]">
              <thead className="text-[11px] uppercase tracking-wider text-mute">
                <tr>
                  {["Tarih", "Varlık", "Tip", "Miktar", "Fiyat", "Komisyon", "Toplam"].map((h) => (
                    <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.list.map((t) => {
                  const symbol = t.symbol || `${t.asset}/USDT`;
                  const buy = t.type === "BUY" || t.side === "BUY";
                  return (
                    <tr key={t.id} className="border-t border-line/70">
                      <td className="px-4 py-2.5 num text-mute">{new Date(t.executedAt).toLocaleString("tr-TR")}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{t.asset}</div>
                        <div className="text-[11px] text-mute">{symbol}</div>
                      </td>
                      <td className={`px-4 py-2.5 ${buy ? "text-gain" : t.type === "SELL" ? "text-loss" : ""}`}>{typeLabel(t.type)}</td>
                      <td className="px-4 py-2.5 num">{t.quantity} {t.asset}</td>
                      <td className="px-4 py-2.5 num">{formatPrice(symbol, t.price)}</td>
                      <td className="px-4 py-2.5 num text-mute">{t.fee ? `${t.fee} ${t.feeAsset ?? ""}` : "—"}</td>
                      <td className="px-4 py-2.5 num">{formatPrice(symbol, t.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function typeLabel(type: string) {
  switch (type) {
    case "BUY":
      return "Alış";
    case "SELL":
      return "Satış";
    case "DEPOSIT":
      return "Yatırma";
    case "WITHDRAWAL":
      return "Çekme";
    case "FEE":
      return "Komisyon";
    default:
      return type;
  }
}
