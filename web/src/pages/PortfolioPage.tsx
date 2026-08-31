import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatMoney, formatPct, formatPrice, pnlClass, providerLabel } from "../lib/format";
import { applyLivePrice, groupByProvider, providerKind, totalsOf } from "../lib/positions";
import { AddPositionModal } from "../components/AddPositionModal";
import { CashBalanceModal } from "../components/CashBalanceModal";
import { ClosePositionModal } from "../components/ClosePositionModal";
import { EditPositionModal } from "../components/EditPositionModal";
import { PositionBook } from "../components/PositionBook";
import { PriceCell } from "../components/PriceCell";
import { useLiveSocket } from "../hooks/useLiveSocket";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { usePriceStore, type PositionRow } from "../stores/app";

const COLORS = ["#7dd3c0", "#e6c36a", "#6ea8fe", "#c4b5fd", "#f07178", "#94a3b8", "#fb923c", "#34d399"];

type BookGroup = ReturnType<typeof groupByProvider>[number] & {
  cash: number;
  bookValue: number;
  sharePct: number;
};

export function PortfolioPage() {
  const { data, load } = usePortfolioData();
  const prices = usePriceStore((s) => s.prices);
  const [open, setOpen] = useState(false);
  const [addBook, setAddBook] = useState<string | undefined>();
  const [closing, setClosing] = useState<PositionRow | null>(null);
  const [cashEdit, setCashEdit] = useState<{ provider?: string; amount?: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<PositionRow | null>(null);

  useLiveSocket(load);

  const rows = useMemo(() => {
    const list = (data?.positions ?? []).map((p) => applyLivePrice(p, prices));
    list.sort((a, b) => b.valueBase - a.valueBase);
    return list;
  }, [data, prices]);

  const cashByProvider = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of data?.cashBalances ?? []) map.set(c.provider, c.amount);
    return map;
  }, [data?.cashBalances]);

  const books: BookGroup[] = useMemo(() => {
    const total = data?.summary.totalValue || 1;
    const base = groupByProvider(rows);
    const seen = new Set(base.map((g) => g.provider));
    for (const c of data?.cashBalances ?? []) {
      if (!seen.has(c.provider) && c.amount > 0) {
        base.push({ provider: c.provider, rows: [], count: 0, value: 0, invested: 0, pnl: 0, pct: 0 });
        seen.add(c.provider);
      }
    }
    return base
      .map((g) => {
        const cash = cashByProvider.get(g.provider) ?? 0;
        const bookValue = g.value + cash;
        return { ...g, cash, bookValue, sharePct: (bookValue / total) * 100 };
      })
      .sort((a, b) => b.bookValue - a.bookValue);
  }, [rows, data?.cashBalances, data?.summary.totalValue, cashByProvider]);

  // Keep selection valid
  useEffect(() => {
    if (!books.length) {
      setSelected(null);
      return;
    }
    if (!selected || !books.some((b) => b.provider === selected)) {
      setSelected(books[0]!.provider);
    }
  }, [books, selected]);

  const grand = useMemo(() => totalsOf(rows), [rows]);
  const cashTotal = useMemo(
    () => (data?.cashBalances ?? []).reduce((s, c) => s + c.amount, 0),
    [data?.cashBalances],
  );
  const active = books.find((b) => b.provider === selected) ?? null;

  const chartData = useMemo(
    () => books.filter((b) => b.bookValue > 0).map((b) => ({
      name: providerLabel(b.provider),
      provider: b.provider,
      value: b.bookValue,
      pct: b.sharePct,
    })),
    [books],
  );

  if (!data) return <div className="text-mute">Yükleniyor…</div>;
  const ccy = data.summary.currency;
  const bookNames = books.map((b) => b.provider);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-semibold">Portföy</h1>
          <p className="text-xs text-mute mt-0.5">
            Hesap seç → detay · tablo: <Link to="/positions" className="text-accent">Pozisyonlar</Link>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-lg border border-line px-3 py-2 text-sm text-mute hover:text-white"
            onClick={() => setCashEdit(active ? { provider: active.provider, amount: active.cash } : {})}
          >
            Nakit
          </button>
          <button
            type="button"
            className="rounded-lg bg-accent/20 text-accent px-3 py-2 text-sm"
            onClick={() => { setAddBook(active?.provider); setOpen(true); }}
          >
            + Pozisyon
          </button>
        </div>
      </div>

      {/* Özet şeridi */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-3">
        <SummaryTile label="Toplam" value={formatMoney(data.summary.totalValue, ccy)} large />
        <SummaryTile label="Yatırılan" value={formatMoney(grand.invested, ccy, 0)} />
        <SummaryTile label="Nakit" value={formatMoney(cashTotal || data.summary.cash, ccy, 0)} />
        <SummaryTile
          label="Günlük getiri"
          value={`${formatMoney(data.summary.todayPnl, ccy, 0)} · ${formatPct(data.summary.dailyChangePct ?? 0)}`}
          n={data.summary.todayPnl}
        />
        <SummaryTile label="Kâr / zarar" value={formatMoney(grand.pnl, ccy, 0)} n={grand.pnl} />
        <SummaryTile label="Getiri" value={formatPct(grand.pct)} n={grand.pct} />
        <SummaryTile
          label="USD getiri"
          value={formatPct(data.summary.usdReturnPct ?? 0)}
          n={data.summary.usdReturnPct ?? 0}
        />
      </div>

      {/* Dağılım çubuğu */}
      {chartData.length > 0 && (
        <section className="rounded-2xl border border-line bg-ink-900 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium">Dağılım</h2>
            <span className="text-[11px] text-mute">hesaba tıkla</span>
          </div>
          <div className="flex h-3 rounded-full overflow-hidden bg-ink-800">
            {chartData.map((r, i) => (
              <button
                key={r.provider}
                type="button"
                title={`${r.name} ${r.pct.toFixed(1)}%`}
                className={`h-full transition opacity-90 hover:opacity-100 ${selected === r.provider ? "ring-2 ring-white/40 ring-inset" : ""}`}
                style={{ width: `${Math.max(r.pct, 1.5)}%`, background: COLORS[i % COLORS.length] }}
                onClick={() => setSelected(r.provider)}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {chartData.map((r, i) => (
              <button
                key={r.provider}
                type="button"
                onClick={() => setSelected(r.provider)}
                className={`inline-flex items-center gap-2 text-xs rounded-lg px-2 py-1 ${
                  selected === r.provider ? "bg-ink-800 text-white" : "text-mute hover:text-white"
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                {r.name}
                <span className="num">{r.pct.toFixed(0)}%</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {!books.length ? (
        <div className="rounded-2xl border border-line bg-ink-900 px-4 py-10 text-center text-sm text-mute">
          Henüz pozisyon yok. Nakit veya pozisyon ekle.
        </div>
      ) : (
        <div className="grid lg:grid-cols-[minmax(240px,320px)_1fr] gap-4 items-start">
          {/* Hesap listesi */}
          <aside className="rounded-2xl border border-line bg-ink-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-line text-[11px] uppercase tracking-wider text-mute">
              Hesaplar
            </div>
            <div className="divide-y divide-line/70 max-h-[70vh] overflow-auto">
              {books.map((b, i) => {
                const on = selected === b.provider;
                return (
                  <button
                    key={b.provider}
                    type="button"
                    onClick={() => setSelected(b.provider)}
                    className={`w-full text-left px-4 py-3.5 transition ${
                      on ? "bg-ink-850" : "hover:bg-ink-850/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
                      <div className="min-w-0 flex-1">
                        <div className={`font-medium truncate ${on ? "text-white" : ""}`}>
                          {providerLabel(b.provider)}
                        </div>
                        <div className="text-[11px] text-mute">
                          {b.count} pozisyon{b.cash > 0 ? " · nakit" : ""}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2 pl-5">
                      <span className="num text-base font-medium">{formatMoney(b.bookValue, ccy, 0)}</span>
                      <span className="text-xs num text-mute">{b.sharePct.toFixed(0)}%</span>
                    </div>
                    {b.invested > 0 && (
                      <div className={`pl-5 text-[11px] num ${pnlClass(b.pnl)}`}>
                        {formatMoney(b.pnl, ccy, 0)} · {formatPct(b.pct)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Seçili hesap detayı */}
          <main className="rounded-2xl border border-line bg-ink-900 min-h-[320px]">
            {active ? (
              <>
                <div className="px-5 py-4 border-b border-line flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-mute">{providerKind(active.provider)}</div>
                    <h2 className="text-xl font-semibold mt-0.5">{providerLabel(active.provider)}</h2>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      <span className="text-mute">Değer <span className="text-white num ml-1">{formatMoney(active.bookValue, ccy, 0)}</span></span>
                      <span className="text-mute">Yatırılan <span className="text-white num ml-1">{formatMoney(active.invested, ccy, 0)}</span></span>
                      {active.invested > 0 && (
                        <span className="text-mute">
                          PnL{" "}
                          <span className={`num ml-1 ${pnlClass(active.pnl)}`}>
                            {formatMoney(active.pnl, ccy, 0)} · {formatPct(active.pct)}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="w-28 h-28 shrink-0 hidden sm:block">
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          data={[
                            { name: active.provider, value: Math.max(active.bookValue, 0.01) },
                            { name: "rest", value: Math.max(data.summary.totalValue - active.bookValue, 0.01) },
                          ]}
                          dataKey="value"
                          innerRadius={28}
                          outerRadius={42}
                          stroke="transparent"
                          startAngle={90}
                          endAngle={-270}
                        >
                          <Cell fill={COLORS[books.findIndex((b) => b.provider === active.provider) % COLORS.length]} />
                          <Cell fill="#1e2430" />
                        </Pie>
                        <Tooltip formatter={(v: number) => formatMoney(v, ccy, 0)} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="text-center text-[11px] text-mute -mt-2 num">{active.sharePct.toFixed(1)}%</div>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  {active.cash > 0 && (
                    <article className="rounded-2xl border border-dashed border-line bg-ink-850/40 px-4 py-4 flex flex-col gap-2">
                      <div className="text-[10px] uppercase tracking-wider text-mute">Nakit</div>
                      <div className="num text-2xl font-semibold">{formatMoney(active.cash, ccy, 0)}</div>
                      <button
                        type="button"
                        className="text-xs text-accent self-start"
                        onClick={() => setCashEdit({ provider: active.provider, amount: active.cash })}
                      >
                        Düzenle
                      </button>
                    </article>
                  )}

                  {active.rows.length === 0 && active.cash <= 0 && (
                    <div className="py-12 text-center text-sm text-mute">Bu hesapta pozisyon yok</div>
                  )}

                  <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {active.rows.map((p) => (
                      <PositionCard
                        key={p.id}
                        p={p}
                        ccy={ccy}
                        liveFx={data.summary.fx?.TRY ?? data.summary.fxTry ?? 0}
                        onSell={() => setClosing(p)}
                        onEdit={() => setEditing(p)}
                      />
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="grid place-items-center h-80 text-sm text-mute">Hesap seç</div>
            )}
          </main>
        </div>
      )}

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
          onDone={load}
        />
      )}
      {cashEdit && (
        <CashBalanceModal
          currency={ccy}
          providers={bookNames}
          defaultProvider={cashEdit.provider}
          initialAmount={cashEdit.amount ?? 0}
          onClose={() => setCashEdit(null)}
          onSaved={load}
        />
      )}
      {editing && (
        <EditPositionModal
          position={editing}
          liveFx={data.summary.fx?.TRY ?? data.summary.fxTry ?? 0}
          onClose={() => setEditing(null)}
          onSaved={() => load()}
        />
      )}
    </div>
  );
}

function SummaryTile({ label, value, n, large }: { label: string; value: string; n?: number; large?: boolean }) {
  return (
    <div className={`rounded-xl border border-line bg-ink-900 ${large ? "p-4 col-span-2 lg:col-span-1" : "p-3"}`}>
      <div className="text-[10px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`mt-1 num ${large ? "text-2xl font-semibold" : "text-base"} ${n != null ? pnlClass(n) : ""}`}>
        {value}
      </div>
    </div>
  );
}

function PositionCard({
  p,
  ccy,
  liveFx,
  onSell,
  onEdit,
}: {
  p: PositionRow;
  ccy: string;
  liveFx: number;
  onSell: () => void;
  onEdit: () => void;
}) {
  return (
    <article className="rounded-2xl border border-line bg-ink-850/40 p-4 flex flex-col gap-4 h-full hover:bg-ink-850/70 transition">
      <div>
        <Link to={`/positions/${p.id}`} className="text-xl font-semibold hover:text-accent tracking-tight">
          {p.asset}
        </Link>
        <div className="text-[11px] text-mute mt-0.5">{p.symbol} · {p.side}</div>
      </div>

      <div>
        <div className="num text-2xl font-semibold tracking-tight">{formatMoney(p.valueBase, ccy, 0)}</div>
        <div className={`mt-1 text-sm num ${pnlClass(p.pnlBase)}`}>
          {formatMoney(p.pnlBase, ccy, 0)} · {formatPct(p.pnlPercent)}
        </div>
        {p.pnlUsd != null && (
          <div className={`mt-1 text-xs num ${pnlClass(p.pnlUsd)}`}>
            USD {p.pnlUsd >= 0 ? "+" : ""}
            {p.pnlUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })} · {formatPct(p.pnlUsdPercent ?? 0)}
          </div>
        )}
        {p.dayChangePct != null && (
          <div className={`mt-1 text-xs num ${pnlClass(p.dayChangePct)}`}>
            Günlük {formatPct(p.dayChangePct)}
            {p.dayPnlBase != null ? ` · ${formatMoney(p.dayPnlBase, ccy, 0)}` : ""}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 flex-1">
        <MetricRow label="Miktar" value={`${p.quantity} ${p.asset}`} />
        <MetricRow label="Alış" value={formatPrice(p.symbol, p.averageEntryPrice)} />
        <MetricRow
          label="Güncel"
          value={<PriceCell symbol={p.symbol} fallback={p.currentPrice} provider={p.provider} />}
        />
        <MetricRow label="Yatırılan" value={formatMoney(p.investedBase, ccy, 0)} />
        {liveFx > 0 && (
          <MetricRow
            label="Anlık kur"
            value={`$1 = ₺${liveFx.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`}
          />
        )}
        <MetricRow
          label="Alım kuru"
          value={
            p.entryFxTry && p.entryFxTry > 0
              ? `$1 = ₺${p.entryFxTry.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`
              : "—"
          }
        />
        {p.investedUsd != null && (
          <MetricRow
            label="USD maliyet"
            value={`$${p.investedUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}`}
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-3 pt-3 border-t border-line/60 mt-auto">
        <Link to={`/positions/${p.id}`} className="text-xs text-mute hover:text-white">Detay</Link>
        <div className="flex items-center gap-3">
          <button type="button" className="text-xs text-mute hover:text-white" onClick={onEdit}>Düzenle</button>
          <button type="button" className="text-xs text-accent hover:underline" onClick={onSell}>Sat</button>
        </div>
      </div>
    </article>
  );
}

function MetricRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-[10px] uppercase tracking-wider text-mute shrink-0">{label}</span>
      <span className="num text-right truncate">{value}</span>
    </div>
  );
}

export function PositionsPage() {
  return <PositionBook title="Pozisyonlar" />;
}
