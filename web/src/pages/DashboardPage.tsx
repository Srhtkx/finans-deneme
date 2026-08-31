import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Area, AreaChart, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { formatMoney, formatPct, pnlClass, providerLabel } from "../lib/format";
import { useLiveSocket } from "../hooks/useLiveSocket";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { PriceCell } from "../components/PriceCell";
import { Loading } from "../components/Loading";
import { ClosePositionModal } from "../components/ClosePositionModal";
import { CashBalanceModal } from "../components/CashBalanceModal";
import type { PortfolioPayload, PositionRow } from "../stores/app";

const COLORS = ["#5eead4", "#e6c36a", "#6ea8fe", "#c4b5fd", "#f07178", "#94a3b8"];

export function DashboardPage() {
  const { data, load } = usePortfolioData();
  const [range, setRange] = useState("1M");
  const [perf, setPerf] = useState<{
    series: { t: number; v: number }[];
    change: number;
    changePct: number;
    startValue: number;
    endValue: number;
  } | null>(null);
  const [closing, setClosing] = useState<PositionRow | null>(null);
  const [cashOpen, setCashOpen] = useState(false);
  const [cashPrefill, setCashPrefill] = useState<{ provider?: string; amount?: number }>({});
  const [pnlSort, setPnlSort] = useState<"desc" | "asc">("desc");
  const [pnlSortBy, setPnlSortBy] = useState<"pnl" | "pct">("pnl");

  useLiveSocket(load);

  useEffect(() => {
    void api<{
      series: { t: number; v: number }[];
      change: number;
      changePct: number;
      startValue: number;
      endValue: number;
    }>(`/api/portfolio/performance?range=${range}`).then(setPerf).catch(() => undefined);
  }, [range]);

  const openRows = useMemo(() => {
    if (!data) return [];
    const list = [...data.positions].filter((p) => p.asset !== "USDT" && p.asset !== "USDC" && p.asset !== "FDUSD");
    list.sort((a, b) => {
      const av = pnlSortBy === "pct" ? a.pnlPercent : a.pnlBase;
      const bv = pnlSortBy === "pct" ? b.pnlPercent : b.pnlBase;
      return pnlSort === "desc" ? bv - av : av - bv;
    });
    return list;
  }, [data, pnlSort, pnlSortBy]);

  if (!data) return <Loading />;
  const { summary, risk, allocations, positions, connections, cashBalances = [] } = data;
  const cashBooks = [...new Set([
    ...positions.map((p) => p.provider),
    ...cashBalances.map((c) => c.provider),
  ])];
  const series = perf?.series ?? [];
  const chartData = series.map((p) => ({
    t: range === "1D"
      ? new Date(p.t).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
      : new Date(p.t).toLocaleDateString("tr-TR"),
    v: p.v,
  }));

  return (
    <div className="space-y-5">
      <ProviderBanners connections={connections} />
      <section className="hero-glow panel rounded-2xl p-6 md:p-7 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="relative">
          <div className="text-[11px] uppercase tracking-[0.22em] text-mute">Toplam Portföy</div>
          <div className="mt-2 text-4xl md:text-[52px] font-semibold num tracking-tight leading-none">
            {formatMoney(summary.totalValue, summary.currency)}
          </div>
          <div className="mt-3 text-xs text-mute">
            {summary.openPositions} açık pozisyon · {formatMoney(summary.invested, summary.currency, 0)} yatırılan
          </div>
        </div>
        <div className="relative text-left md:text-right space-y-3">
          <div className="inline-flex md:flex flex-col rounded-xl border border-white/[0.06] bg-black/20 px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-mute">Günlük getiri</div>
            <div className={`text-xl num ${pnlClass(summary.todayPnl)}`}>
              {summary.todayPnl >= 0 ? "+" : ""}
              {formatMoney(summary.todayPnl, summary.currency, 0)}
              <span className="text-sm ml-2 opacity-80">{formatPct(summary.dailyChangePct ?? 0)}</span>
            </div>
          </div>
          <div>
            <div className={`text-base num ${pnlClass(summary.unrealizedPnl)}`}>
              {summary.unrealizedPnl >= 0 ? "+" : ""}
              {formatMoney(summary.unrealizedPnl, summary.currency)} açık
            </div>
            <div className={`text-sm num ${pnlClass(summary.pnlPercent)}`}>{formatPct(summary.pnlPercent)} toplam</div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat
          label="Günlük getiri"
          value={`${formatMoney(summary.todayPnl, summary.currency, 0)} · ${formatPct(summary.dailyChangePct ?? 0)}`}
          n={summary.todayPnl}
        />
        <Stat label="Haftalık PnL" value={formatMoney(summary.weekPnl, summary.currency)} n={summary.weekPnl} />
        <Stat label="Aylık PnL" value={formatMoney(summary.monthPnl, summary.currency)} n={summary.monthPnl} />
        <Stat label="Toplam PnL" value={formatMoney(summary.unrealizedPnl + summary.realizedPnl, summary.currency)} n={summary.unrealizedPnl + summary.realizedPnl} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Mini label="Portföy" value={formatMoney(summary.totalValue, summary.currency, 0)} />
        <Mini label="Yatırılan" value={formatMoney(summary.invested, summary.currency, 0)} />
        <button type="button" className="text-left rounded-xl border border-white/[0.06] bg-ink-900/70 p-3 hover:bg-ink-850/80 transition" onClick={() => { setCashPrefill({}); setCashOpen(true); }}>
          <div className="text-[10px] uppercase tracking-wider text-mute">Nakit · düzenle</div>
          <div className="mt-1 text-sm num">{formatMoney(summary.cash, summary.currency, 0)}</div>
        </button>
        <Mini label="Gerçekleşmemiş" value={formatMoney(summary.unrealizedPnl, summary.currency, 0)} n={summary.unrealizedPnl} />
        <Mini label="Gerçekleşmiş" value={formatMoney(summary.realizedPnl, summary.currency, 0)} n={summary.realizedPnl} />
        <Mini label="USD getiri" value={formatPct(summary.usdReturnPct ?? 0)} n={summary.usdReturnPct ?? 0} />
        <Mini label="USD PnL" value={`$${(summary.usdPnl ?? 0).toLocaleString("en-US", { maximumFractionDigits: 0 })}`} n={summary.usdPnl ?? 0} />
        <Mini label="Ödenen vergi" value={formatMoney(summary.taxPaid ?? 0, summary.currency, 0)} n={(summary.taxPaid ?? 0) ? -1 : undefined} />
        <Mini label="Komisyon" value={formatMoney(summary.commissionPaid ?? 0, summary.currency, 0)} n={(summary.commissionPaid ?? 0) ? -1 : undefined} />
        <Mini label="Açık pozisyon" value={String(summary.openPositions)} />
      </div>

      {cashBalances.length > 0 && (
        <section className="panel rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium">Nakit bakiyeler</h2>
            <button type="button" className="text-xs text-accent" onClick={() => { setCashPrefill({}); setCashOpen(true); }}>+ / düzenle</button>
          </div>
          <div className="flex flex-wrap gap-3">
            {cashBalances.map((c) => (
              <button
                key={c.id}
                type="button"
                className="rounded-lg border border-line bg-ink-850 px-3 py-2 text-left hover:border-accent/40"
                onClick={() => { setCashPrefill({ provider: c.provider, amount: c.amount }); setCashOpen(true); }}
              >
                <div className="text-[11px] text-mute">{providerLabel(c.provider)}</div>
                <div className="num text-sm">{formatMoney(c.amount, summary.currency, 0)}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="panel rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-medium">Portföy Performansı</h2>
            {perf && (
              <div className={`mt-1 text-sm num ${pnlClass(perf.change)}`}>
                {perf.change >= 0 ? "+" : ""}
                {formatMoney(perf.change, summary.currency, 0)} · {formatPct(perf.changePct)}
              </div>
            )}
          </div>
          <div className="seg">
            {["1D", "1W", "1M", "3M", "6M", "1Y", "ALL"].map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 text-[11px] rounded-md transition ${range === r ? "bg-accent/15 text-accent" : "text-mute hover:text-white"}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="h-56">
          {chartData.length > 1 ? (
            <ResponsiveContainer>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="pv" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#5eead4" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#5eead4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="t" hide />
                <YAxis hide domain={["dataMin", "dataMax"]} />
                <Tooltip
                  contentStyle={{ background: "#0c0e13", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12 }}
                  formatter={(v: number) => formatMoney(v, summary.currency, 0)}
                />
                <Area type="monotone" dataKey="v" stroke="#5eead4" fill="url(#pv)" strokeWidth={1.5} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full grid place-items-center text-sm text-mute">Performans verisi yükleniyor…</div>
          )}
        </div>
        <div className="mt-2 text-[11px] text-mute">
          Pozisyon açılışından ve yatırılan tutardan. Dönem başı {perf ? formatMoney(perf.startValue, summary.currency, 0) : "—"}
        </div>
      </section>

      <div className="grid lg:grid-cols-3 gap-4">
        <Donut title="Varlık Dağılımı" rows={allocations.assets} currency={summary.currency} />
        <Donut title="Borsa Dağılımı" rows={allocations.exchanges.map((r) => ({ ...r, name: providerLabel(r.name) }))} currency={summary.currency} />
        <RiskCard risk={risk} currency={summary.currency} />
      </div>

      <section className="panel rounded-2xl overflow-hidden">
        <div className="px-5 py-3 text-sm font-medium border-b border-line flex items-center justify-between">
          <span>Açık Pozisyonlar</span>
          <div className="flex items-center gap-3">
            <Link to="/positions/closed" className="text-xs text-mute font-normal hover:text-white">Kapananlar</Link>
            <Link to="/positions" className="text-xs text-accent font-normal">Tümü · {openRows.length}</Link>
          </div>
        </div>
        <div className="overflow-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead className="text-[11px] uppercase tracking-wider text-mute">
            <tr>
              {["Varlık", "Platform", "Pozisyon", "Miktar", "Ortalama", "Güncel", "Değer"].map((h) => (
                <th key={h} className="px-4 py-2 text-left font-medium">{h}</th>
              ))}
              <th className="px-4 py-2 text-left font-medium">Günlük</th>
              <th className="px-4 py-2 text-left font-medium">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-white"
                  title={pnlSort === "desc" ? "Büyükten küçüğe" : "Küçükten büyüğe"}
                  onClick={() => {
                    if (pnlSortBy === "pnl") setPnlSort((s) => (s === "desc" ? "asc" : "desc"));
                    else { setPnlSortBy("pnl"); setPnlSort("desc"); }
                  }}
                >
                  PnL
                  {pnlSortBy === "pnl" && (
                    <span className="text-accent normal-case tracking-normal">{pnlSort === "desc" ? "↓" : "↑"}</span>
                  )}
                </button>
              </th>
              <th className="px-4 py-2 text-left font-medium">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-white"
                  onClick={() => {
                    if (pnlSortBy === "pct") setPnlSort((s) => (s === "desc" ? "asc" : "desc"));
                    else { setPnlSortBy("pct"); setPnlSort("desc"); }
                  }}
                >
                  PnL %
                  {pnlSortBy === "pct" && (
                    <span className="text-accent normal-case tracking-normal">{pnlSort === "desc" ? "↓" : "↑"}</span>
                  )}
                </button>
              </th>
              <th className="px-4 py-2 text-left font-medium" />
            </tr>
          </thead>
          <tbody>
            {openRows.map((p) => (
              <tr key={p.id} className="border-t border-white/[0.05] hover:bg-white/[0.03] transition-colors">
                <td className="px-4 py-2.5">
                  <Link to={`/positions/${p.id}`} className="font-medium">{p.asset}</Link>
                </td>
                <td className="px-4 py-2.5 text-mute">{providerLabel(p.provider)}</td>
                <td className="px-4 py-2.5">{p.positionType}</td>
                <td className="px-4 py-2.5 num">{p.quantity} {p.asset}</td>
                <td className="px-4 py-2.5 num">{p.averageEntryPrice.toLocaleString()}</td>
                <td className="px-4 py-2.5"><PriceCell symbol={p.symbol} fallback={p.currentPrice} provider={p.provider} /></td>
                <td className="px-4 py-2.5 num">{formatMoney(p.valueBase, summary.currency, 0)}</td>
                <td className={`px-4 py-2.5 num ${p.dayChangePct != null ? pnlClass(p.dayChangePct) : "text-mute"}`}>
                  {p.dayChangePct != null ? formatPct(p.dayChangePct) : "—"}
                </td>
                <td className={`px-4 py-2.5 num ${pnlClass(p.pnlBase)}`}>{formatMoney(p.pnlBase, summary.currency, 0)}</td>
                <td className={`px-4 py-2.5 num ${pnlClass(p.pnlPercent)}`}>{formatPct(p.pnlPercent)}</td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    className="text-xs text-accent hover:underline"
                    onClick={() => setClosing(p)}
                  >
                    Sat
                  </button>
                </td>
              </tr>
            ))}
            {!openRows.length && (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-mute text-sm">Açık pozisyon yok</td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </section>
      {closing && (
        <ClosePositionModal
          position={closing}
          currency={summary.currency}
          onClose={() => setClosing(null)}
          onDone={load}
        />
      )}
      {cashOpen && (
        <CashBalanceModal
          currency={summary.currency}
          providers={cashBooks}
          defaultProvider={cashPrefill.provider}
          initialAmount={cashPrefill.amount ?? 0}
          onClose={() => setCashOpen(false)}
          onSaved={load}
        />
      )}
    </div>
  );
}

function Stat({ label, value, n }: { label: string; value: string; n: number }) {
  const tone = n > 0 ? "from-gain/20" : n < 0 ? "from-loss/20" : "from-white/10";
  return (
    <div className="relative overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/80 p-4">
      <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${tone} to-transparent`} />
      <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`mt-1 text-lg num ${pnlClass(n)}`}>{value}</div>
    </div>
  );
}

function Mini({ label, value, n }: { label: string; value: string; n?: number }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-900/70 p-3 hover:bg-ink-850/80 transition">
      <div className="text-[10px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`mt-1 text-sm num ${n != null ? pnlClass(n) : ""}`}>{value}</div>
    </div>
  );
}

function Donut({
  title,
  rows,
  currency,
}: {
  title: string;
  rows: { name: string; value: number; pct: number }[];
  currency: string;
}) {
  const chart = useMemo(() => rows.slice(0, 6), [rows]);
  return (
    <div className="panel rounded-2xl p-5">
      <h3 className="text-sm font-medium mb-3">{title}</h3>
      <div className="h-44">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={chart} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={2}>
              {chart.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip formatter={(v: number) => formatMoney(v, currency, 0)} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1 text-xs">
        {rows.slice(0, 6).map((r, i) => (
          <li key={r.name} className="flex justify-between">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
              {r.name}
            </span>
            <span className="num text-mute">{r.pct.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RiskCard({ risk, currency }: { risk: PortfolioPayload["risk"]; currency: string }) {
  return (
    <div className="panel rounded-2xl p-5">
      <div className="flex items-start justify-between">
        <h3 className="text-sm font-medium">Risk Skoru</h3>
        <span title={risk.explanation} className="text-[11px] text-mute cursor-help">
          ?
        </span>
      </div>
      <div className="mt-3 flex items-end gap-3">
        <div className="text-4xl font-semibold num">{risk.score}</div>
        <div className="text-mute mb-1">/ 100</div>
        <div className={`mb-1 text-xs ${risk.level === "HIGH" ? "text-loss" : risk.level === "MEDIUM" ? "text-amber-300" : "text-gain"}`}>
          {risk.level}
        </div>
      </div>
      <ul className="mt-4 space-y-1.5 text-xs text-mute">
        <li>En büyük: {risk.largestPosition?.asset} ({risk.concentrationPct.toFixed(1)}%)</li>
        <li>Long: {formatMoney(risk.longExposure, currency, 0)}</li>
        <li>Short: {formatMoney(risk.shortExposure, currency, 0)}</li>
        <li>Net: {formatMoney(risk.netExposure, currency, 0)}</li>
        <li>Stablecoin: {risk.stablecoinPct.toFixed(1)}%</li>
        <li>Kaldıraç: {risk.leverage.toFixed(2)}x</li>
        <li>En yüksek PnL: {formatMoney(risk.bestPnl, currency, 0)}</li>
        <li>En yüksek zarar: {formatMoney(risk.worstPnl, currency, 0)}</li>
      </ul>
    </div>
  );
}

function ProviderBanners({ connections }: { connections: PortfolioPayload["connections"] }) {
  const bad = connections.filter((c) => c.status === "error");
  if (!bad.length) return null;
  return (
    <div className="space-y-2">
      {bad.map((c) => (
        <div key={c.id} className="rounded-xl border border-loss/30 bg-loss/5 px-4 py-3 text-sm flex justify-between">
          <div>
            <div className="capitalize">{c.provider} connection unavailable</div>
            <div className="text-xs text-mute">Last successful sync: {c.lastSuccessAt ? new Date(c.lastSuccessAt).toLocaleTimeString() : "—"}</div>
          </div>
          <button className="text-accent text-xs" onClick={() => api("/api/positions/sync", { method: "POST" })}>
            Retry
          </button>
        </div>
      ))}
    </div>
  );
}
