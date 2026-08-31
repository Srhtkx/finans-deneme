import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { formatMoney, formatPct, pnlClass, providerLabel } from "../lib/format";
import { applyLivePrice, groupByProvider, providerKind, totalsOf } from "../lib/positions";
import { PriceCell } from "./PriceCell";
import { AddPositionModal } from "./AddPositionModal";
import { ClosePositionModal } from "./ClosePositionModal";
import { CashBalanceModal } from "./CashBalanceModal";
import { EditPositionModal } from "./EditPositionModal";
import { useLiveSocket } from "../hooks/useLiveSocket";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { usePriceStore, type PositionRow } from "../stores/app";

export function PositionBook({ title }: { title: string }) {
  const { data, load } = usePortfolioData();
  const prices = usePriceStore((s) => s.prices);
  const [sort, setSort] = useState<"pnl" | "value">("pnl");
  const [type, setType] = useState("all");
  const [asset, setAsset] = useState("");
  const [open, setOpen] = useState(false);
  const [addBook, setAddBook] = useState<string | undefined>();
  const [closing, setClosing] = useState<PositionRow | null>(null);
  const [editing, setEditing] = useState<PositionRow | null>(null);
  const [cashEdit, setCashEdit] = useState<{ provider?: string; amount?: number } | null>(null);
  const [msg, setMsg] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useLiveSocket(load);

  const rows = useMemo(() => {
    let list = (data?.positions ?? []).map((p) => applyLivePrice(p, prices));
    if (type !== "all") list = list.filter((p) => p.positionType === type);
    if (asset) list = list.filter((p) => p.asset.toLowerCase().includes(asset.toLowerCase()) || p.symbol.toLowerCase().includes(asset.toLowerCase()));
    list.sort((a, b) => (sort === "pnl" ? b.pnlBase - a.pnlBase : b.valueBase - a.valueBase));
    return list;
  }, [data, prices, sort, asset, type]);

  const cashByProvider = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of data?.cashBalances ?? []) map.set(c.provider, c.amount);
    return map;
  }, [data?.cashBalances]);

  const groups = useMemo(() => {
    const base = groupByProvider(rows);
    const seen = new Set(base.map((g) => g.provider));
    for (const c of data?.cashBalances ?? []) {
      if (!seen.has(c.provider) && c.amount > 0) {
        base.push({ provider: c.provider, rows: [], count: 0, value: 0, invested: 0, pnl: 0, pct: 0 });
        seen.add(c.provider);
      }
    }
    return base;
  }, [rows, data?.cashBalances]);

  const grand = useMemo(() => totalsOf(rows), [rows]);
  const cashTotal = useMemo(
    () => (data?.cashBalances ?? []).reduce((s, c) => s + c.amount, 0),
    [data?.cashBalances],
  );

  if (!data) return <div className="text-mute">Yükleniyor…</div>;
  const ccy = data.summary.currency;
  const bookNames = [...new Set([
    ...groups.map((g) => g.provider),
    ...(data.cashBalances ?? []).map((c) => c.provider),
  ])];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-xl font-semibold">{title}</h1>
        <div className="flex items-center gap-2">
          <Link to="/positions/closed" className="text-sm text-mute hover:text-white px-2 py-2">Kapananlar</Link>
          <button
            type="button"
            className="rounded-lg border border-line px-3 py-2 text-sm text-mute hover:text-white"
            onClick={() => setCashEdit({})}
          >
            Nakit yaz
          </button>
          <button className="rounded-lg bg-accent/20 text-accent px-3 py-2 text-sm" onClick={() => { setAddBook(undefined); setOpen(true); }}>
            + Pozisyon ekle
          </button>
        </div>
      </div>
      {msg && <div className="text-xs text-mute">{msg}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <SummaryCard label="Toplam değer" value={formatMoney(data.summary.totalValue, ccy)} />
        <SummaryCard label="Yatırılan" value={formatMoney(grand.invested, ccy)} />
        <SummaryCard label="Nakit" value={formatMoney(cashTotal || data.summary.cash, ccy)} />
        <SummaryCard
          label="Günlük getiri"
          value={`${formatMoney(data.summary.todayPnl, ccy, 0)} · ${formatPct(data.summary.dailyChangePct ?? 0)}`}
          n={data.summary.todayPnl}
        />
        <SummaryCard label="Toplam kâr / zarar" value={formatMoney(grand.pnl, ccy)} n={grand.pnl} />
        <SummaryCard label="Toplam getiri" value={formatPct(grand.pct)} n={grand.pct} />
      </div>

      <div className="flex flex-wrap gap-2">
        <select className="bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm" value={sort} onChange={(e) => setSort(e.target.value as "pnl" | "value")}>
          <option value="pnl">PnL'e göre</option>
          <option value="value">Değere göre</option>
        </select>
        <select className="bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">Tüm tipler</option>
          {["SPOT", "LONG", "SHORT", "FUTURES", "PERPETUAL", "MANUAL"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <input
          className="bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm"
          placeholder="Varlık ara"
          value={asset}
          onChange={(e) => setAsset(e.target.value)}
        />
      </div>

      {groups.length === 0 && (
        <div className="rounded-2xl border border-line bg-ink-900 px-4 py-8 text-center text-sm text-mute">
          Açık pozisyon yok. Nakit veya pozisyon ekleyebilirsin.
        </div>
      )}

      {groups.map((g) => {
        const hidden = Boolean(collapsed[g.provider]);
        const cash = cashByProvider.get(g.provider) ?? 0;
        const bookValue = g.value + cash;
        return (
          <section key={g.provider} className="rounded-2xl border border-line bg-ink-900 overflow-hidden">
            <button
              type="button"
              className="w-full px-4 py-3 flex flex-wrap items-center gap-3 text-left hover:bg-ink-850"
              onClick={() => setCollapsed((s) => ({ ...s, [g.provider]: !s[g.provider] }))}
            >
              <ChevronDown size={16} className={`text-mute shrink-0 transition ${hidden ? "-rotate-90" : ""}`} />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{providerLabel(g.provider)}</div>
                <div className="text-[11px] text-mute">
                  {providerKind(g.provider)} · {g.count} pozisyon
                  {cash > 0 ? ` · nakit ${formatMoney(cash, ccy, 0)}` : ""}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                <Metric label="Değer" value={formatMoney(bookValue, ccy)} />
                <Metric label="Yatırılan" value={formatMoney(g.invested, ccy)} />
                <Metric label="Kâr / zarar" value={formatMoney(g.pnl, ccy)} n={g.pnl} />
                <Metric label="Getiri" value={formatPct(g.pct)} n={g.pct} />
                <span
                  className="text-xs text-mute hover:text-white"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCashEdit({ provider: g.provider, amount: cash });
                  }}
                >
                  Nakit
                </span>
                <span
                  className="text-xs text-accent"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAddBook(g.provider);
                    setOpen(true);
                  }}
                >
                  + Ekle
                </span>
              </div>
            </button>
            {!hidden && (
              <div className="overflow-auto border-t border-line">
                <table className="w-full text-sm min-w-[880px]">
                  <thead className="text-[11px] uppercase tracking-wider text-mute">
                    <tr>
                      {["Varlık", "Pozisyon", "Miktar", "Ortalama", "Güncel", "Değer", "Günlük", "PnL", "PnL %", ""].map((h) => (
                        <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cash > 0 && (
                      <tr className="border-t border-line/70 bg-ink-850/40">
                        <td className="px-4 py-3 font-medium">Nakit</td>
                        <td className="px-4 py-3 text-mute">CASH</td>
                        <td className="px-4 py-3 num">—</td>
                        <td className="px-4 py-3 num">—</td>
                        <td className="px-4 py-3 num">—</td>
                        <td className="px-4 py-3 num">{formatMoney(cash, ccy, 0)}</td>
                        <td className="px-4 py-3 num text-mute">—</td>
                        <td className="px-4 py-3 num text-mute">—</td>
                        <td className="px-4 py-3 num text-mute">—</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            className="text-xs text-accent hover:underline"
                            onClick={() => setCashEdit({ provider: g.provider, amount: cash })}
                          >
                            Düzenle
                          </button>
                        </td>
                      </tr>
                    )}
                    {g.rows.map((p) => (
                      <Row
                        key={p.id}
                        p={p}
                        ccy={ccy}
                        onSell={() => setClosing(p)}
                        onEdit={() => setEditing(p)}
                      />
                    ))}
                    {!g.rows.length && cash <= 0 && (
                      <tr>
                        <td colSpan={10} className="px-4 py-6 text-center text-mute text-sm">Bu hesapta pozisyon yok</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-line bg-ink-850/60 text-sm">
                      <td className="px-4 py-3 font-medium" colSpan={5}>
                        {providerLabel(g.provider)} toplam
                      </td>
                      <td className="px-4 py-3 num">{formatMoney(bookValue, ccy, 0)}</td>
                      <td className={`px-4 py-3 num ${pnlClass(g.pnl)}`}>{formatMoney(g.pnl, ccy, 0)}</td>
                      <td className={`px-4 py-3 num ${pnlClass(g.pct)}`}>{formatPct(g.pct)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {open && (
        <AddPositionModal
          onClose={() => { setOpen(false); setAddBook(undefined); }}
          onCreated={load}
          books={bookNames}
          defaultBook={addBook}
        />
      )}
      {closing && (
        <ClosePositionModal
          position={closing}
          currency={ccy}
          onClose={() => setClosing(null)}
          onDone={() => {
            setMsg("Pozisyon satıldı · kâr/zarar Kapananlar’da");
            load();
          }}
        />
      )}
      {editing && (
        <EditPositionModal
          position={editing}
          liveFx={data?.summary.fx?.TRY ?? data?.summary.fxTry ?? 0}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setMsg("Pozisyon güncellendi");
            load();
          }}
        />
      )}
      {cashEdit && (
        <CashBalanceModal
          currency={ccy}
          providers={bookNames}
          defaultProvider={cashEdit.provider}
          initialAmount={cashEdit.amount ?? 0}
          onClose={() => setCashEdit(null)}
          onSaved={() => {
            setMsg("Nakit bakiye kaydedildi");
            load();
          }}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value, n }: { label: string; value: string; n?: number }) {
  return (
    <div className="rounded-xl border border-line bg-ink-900 p-4">
      <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`mt-1 text-lg num ${n != null ? pnlClass(n) : ""}`}>{value}</div>
    </div>
  );
}

function Metric({ label, value, n }: { label: string; value: string; n?: number }) {
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`num ${n != null ? pnlClass(n) : ""}`}>{value}</div>
    </div>
  );
}

function Row({
  p,
  ccy,
  onSell,
  onEdit,
}: {
  p: PositionRow;
  ccy: string;
  onSell: () => void;
  onEdit: () => void;
}) {
  return (
    <tr className="border-t border-line/70 hover:bg-ink-850">
      <td className="px-4 py-3">
        <Link to={`/positions/${p.id}`} className="font-medium">{p.asset}</Link>
        <div className="text-[11px] text-mute">{p.symbol}</div>
      </td>
      <td className="px-4 py-3">{p.positionType} · {p.side}</td>
      <td className="px-4 py-3 num">{p.quantity} {p.asset}</td>
      <td className="px-4 py-3 num">{p.averageEntryPrice.toLocaleString()}</td>
      <td className="px-4 py-3"><PriceCell symbol={p.symbol} fallback={p.currentPrice} provider={p.provider} /></td>
      <td className="px-4 py-3 num">{formatMoney(p.valueBase, ccy, 0)}</td>
      <td className={`px-4 py-3 num ${p.dayChangePct != null ? pnlClass(p.dayChangePct) : "text-mute"}`}>
        {p.dayChangePct != null ? formatPct(p.dayChangePct) : "—"}
      </td>
      <td className={`px-4 py-3 num ${pnlClass(p.pnlBase)}`}>{formatMoney(p.pnlBase, ccy, 0)}</td>
      <td className={`px-4 py-3 num ${pnlClass(p.pnlPercent)}`}>{formatPct(p.pnlPercent)}</td>
      <td className="px-4 py-3 text-right whitespace-nowrap">
        <button
          type="button"
          className="text-xs text-mute hover:text-white mr-3"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(); }}
        >
          Düzenle
        </button>
        <button
          type="button"
          className="text-xs text-accent hover:underline"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onSell(); }}
        >
          Sat
        </button>
      </td>
    </tr>
  );
}
