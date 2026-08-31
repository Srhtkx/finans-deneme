import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { formatMoney, formatPct, pnlClass, providerLabel } from "../lib/format";
import { groupByProvider, providerKind } from "../lib/positions";
import { Loading } from "../components/Loading";
import { useLiveSocket } from "../hooks/useLiveSocket";
import { usePortfolioData } from "../hooks/usePortfolioData";
import type { PortfolioPayload } from "../stores/app";

const COLORS = ["#5eead4", "#e6c36a", "#6ea8fe", "#c4b5fd", "#f07178", "#94a3b8", "#fb923c", "#34d399"];

const LEVEL_TR: Record<string, string> = {
  LOW: "Düşük",
  MEDIUM: "Orta",
  HIGH: "Yüksek",
};

export function AnalyticsPage() {
  const { data, load } = usePortfolioData();
  const [range, setRange] = useState("1M");
  const [perf, setPerf] = useState<{
    series: { t: number; v: number }[];
    change: number;
    changePct: number;
    startValue: number;
    endValue: number;
  } | null>(null);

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

  const analysis = useMemo(() => (data ? analyzePortfolio(data) : null), [data]);

  if (!data || !analysis) return <Loading />;

  const { summary, risk, allocations, positions } = data;
  const ccy = summary.currency;
  const markets = allocations.markets ?? analysis.markets;
  const factors = risk.factors ?? [];
  const chartData = (perf?.series ?? []).map((p) => ({
    t:
      range === "1D"
        ? new Date(p.t).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
        : new Date(p.t).toLocaleDateString("tr-TR"),
    v: p.v,
  }));
  const levelColor =
    risk.level === "HIGH" ? "text-loss" : risk.level === "MEDIUM" ? "text-amber-300" : "text-gain";

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="display text-2xl font-bold">Analiz</h1>
          <p className="text-sm text-mute mt-1">Dağılım, risk, getiri ve kur etkisi</p>
        </div>
        <div className="text-right text-xs text-mute">
          Anlık kur · $1 = ₺
          {(summary.fxTry ?? summary.fx?.TRY ?? 0).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <Tile label="Portföy" value={formatMoney(summary.totalValue, ccy, 0)} />
        <Tile label="Yatırılan" value={formatMoney(summary.invested, ccy, 0)} />
        <Tile
          label="Günlük getiri"
          value={`${formatMoney(summary.todayPnl, ccy, 0)} · ${formatPct(summary.dailyChangePct ?? 0)}`}
          n={summary.todayPnl}
        />
        <Tile label="Açık PnL" value={formatMoney(summary.unrealizedPnl, ccy, 0)} n={summary.unrealizedPnl} />
        <Tile label="USD getiri" value={formatPct(summary.usdReturnPct ?? 0)} n={summary.usdReturnPct ?? 0} />
        <Tile label="Risk" value={`${risk.score} · ${LEVEL_TR[risk.level] ?? risk.level}`} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <section className="lg:col-span-2 panel rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-medium">Portföy performansı</h2>
              {perf && (
                <div className={`mt-1 text-sm num ${pnlClass(perf.change)}`}>
                  {perf.change >= 0 ? "+" : ""}
                  {formatMoney(perf.change, ccy, 0)} · {formatPct(perf.changePct)}
                </div>
              )}
            </div>
            <div className="seg">
              {["1D", "1W", "1M", "3M", "6M", "1Y", "ALL"].map((r) => (
                <button
                  key={r}
                  type="button"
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
                    <linearGradient id="an-pv" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#5eead4" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#5eead4" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="t" hide />
                  <YAxis hide domain={["dataMin", "dataMax"]} />
                  <Tooltip
                    contentStyle={{ background: "#0c0e13", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12 }}
                    formatter={(v: number) => formatMoney(v, ccy, 0)}
                  />
                  <Area type="monotone" dataKey="v" stroke="#5eead4" fill="url(#an-pv)" strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full grid place-items-center text-sm text-mute">Performans verisi yükleniyor…</div>
            )}
          </div>
          <div className="mt-2 text-[11px] text-mute">Yatırılan tutardan itibaren</div>
        </section>

        <section className="panel rounded-2xl p-5 flex flex-col">
          <div className="flex items-start justify-between">
            <h2 className="text-sm font-medium">Risk skoru</h2>
            <span className={`text-xs ${levelColor}`}>{LEVEL_TR[risk.level] ?? risk.level}</span>
          </div>
          <div className="mt-3 flex items-end gap-2">
            <div className="text-5xl font-semibold num tracking-tight">{risk.score}</div>
            <div className="text-mute mb-1.5 text-sm">/ 100</div>
          </div>
          <div className="mt-3 h-2 rounded-full bg-ink-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                risk.level === "HIGH" ? "bg-loss" : risk.level === "MEDIUM" ? "bg-amber-400" : "bg-gain"
              }`}
              style={{ width: `${risk.score}%` }}
            />
          </div>
          <ul className="mt-4 space-y-3 flex-1">
            {factors.map((f) => (
              <li key={f.id}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-mute">{f.label}</span>
                  <span className="num">
                    {f.points}/{f.max}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-ink-800 overflow-hidden">
                  <div className="h-full rounded-full bg-accent/70" style={{ width: `${(f.points / f.max) * 100}%` }} />
                </div>
                <div className="text-[10px] text-mute mt-0.5">{f.detail}</div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[10px] text-mute leading-relaxed">{risk.explanation}</p>
        </section>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Donut title="Piyasa" rows={markets} currency={ccy} />
        <Donut title="Varlık" rows={allocations.assets} currency={ccy} />
        <Donut
          title="Hesap / kitap"
          rows={allocations.exchanges.map((r) => ({ ...r, name: providerLabel(r.name) }))}
          currency={ccy}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="panel rounded-2xl p-5">
          <h2 className="text-sm font-medium mb-3">PnL liderleri</h2>
          <div className="h-48 mb-3">
            {analysis.pnlBars.length ? (
              <ResponsiveContainer>
                <BarChart data={analysis.pnlBars} layout="vertical" margin={{ left: 8, right: 8, top: 4, bottom: 4 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={56} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ background: "#0c0e13", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12 }}
                    formatter={(v: number) => formatMoney(v, ccy, 0)}
                  />
                  <Bar dataKey="pnl" radius={[0, 4, 4, 0]}>
                    {analysis.pnlBars.map((r) => (
                      <Cell key={r.name} fill={r.pnl >= 0 ? "#5eead4" : "#f07178"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full grid place-items-center text-sm text-mute">Açık pozisyon yok</div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-mute mb-1.5">Kazananlar</div>
              <ul className="space-y-1">
                {analysis.winners.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <Link to={`/positions/${p.id}`} className="hover:text-accent truncate">
                      {p.asset}
                    </Link>
                    <span className={`num shrink-0 ${pnlClass(p.pnlBase)}`}>{formatMoney(p.pnlBase, ccy, 0)}</span>
                  </li>
                ))}
                {!analysis.winners.length && <li className="text-mute">—</li>}
              </ul>
            </div>
            <div>
              <div className="text-mute mb-1.5">Kaybedenler</div>
              <ul className="space-y-1">
                {analysis.losers.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <Link to={`/positions/${p.id}`} className="hover:text-accent truncate">
                      {p.asset}
                    </Link>
                    <span className={`num shrink-0 ${pnlClass(p.pnlBase)}`}>{formatMoney(p.pnlBase, ccy, 0)}</span>
                  </li>
                ))}
                {!analysis.losers.length && <li className="text-mute">—</li>}
              </ul>
            </div>
          </div>
        </section>

        <section className="panel rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-medium">Kur / USD etkisi</h2>
          <div className="grid grid-cols-2 gap-3">
            <Tile
              label="USD PnL"
              value={`$${(summary.usdPnl ?? 0).toLocaleString("en-US", { maximumFractionDigits: 0 })}`}
              n={summary.usdPnl ?? 0}
            />
            <Tile label="USD getiri %" value={formatPct(summary.usdReturnPct ?? 0)} n={summary.usdReturnPct ?? 0} />
            <Tile
              label="Ort. alım kuru"
              value={
                analysis.avgEntryFx > 0
                  ? `₺${analysis.avgEntryFx.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`
                  : "—"
              }
            />
            <Tile label="Kur değişimi" value={formatPct(analysis.avgFxChange)} n={analysis.avgFxChange} />
          </div>
          <p className="text-xs text-mute leading-relaxed">
            TRY maliyet alım kuruna sabitlenir; güncel değer anlık kurla çevrilir. USD getiri fiyat hareketini, kur
            değişimi ise dolar/TL farkını gösterir.
          </p>
          {analysis.fxRows.length > 0 && (
            <div className="overflow-auto max-h-40 border-t border-line pt-3">
              <table className="w-full text-xs">
                <thead className="text-mute">
                  <tr>
                    <th className="text-left font-medium pb-1">Varlık</th>
                    <th className="text-right font-medium pb-1">Alım</th>
                    <th className="text-right font-medium pb-1">Kur Δ</th>
                    <th className="text-right font-medium pb-1">USD %</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.fxRows.map((r) => (
                    <tr key={r.id} className="border-t border-line/50">
                      <td className="py-1.5">{r.asset}</td>
                      <td className="py-1.5 text-right num">
                        {r.entryFx ? r.entryFx.toLocaleString("tr-TR", { maximumFractionDigits: 1 }) : "—"}
                      </td>
                      <td className={`py-1.5 text-right num ${pnlClass(r.fxChange)}`}>{formatPct(r.fxChange)}</td>
                      <td className={`py-1.5 text-right num ${pnlClass(r.usdPct)}`}>{formatPct(r.usdPct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="panel rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-line text-sm font-medium">Konsantrasyon · en büyük paylar</div>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-wider text-mute">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Varlık</th>
                  <th className="px-4 py-2 text-right font-medium">Değer</th>
                  <th className="px-4 py-2 text-right font-medium">Pay</th>
                  <th className="px-4 py-2 text-right font-medium">PnL</th>
                </tr>
              </thead>
              <tbody>
                {analysis.topHoldings.map((p) => (
                  <tr key={p.id} className="border-t border-white/[0.06] hover:bg-white/[0.03]">
                    <td className="px-4 py-2.5">
                      <Link to={`/positions/${p.id}`} className="font-medium hover:text-accent">
                        {p.asset}
                      </Link>
                      <div className="text-[11px] text-mute">{providerLabel(p.provider)}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right num">{formatMoney(p.valueBase, ccy, 0)}</td>
                    <td className="px-4 py-2.5 text-right num text-mute">{p.sharePct.toFixed(1)}%</td>
                    <td className={`px-4 py-2.5 text-right num ${pnlClass(p.pnlBase)}`}>
                      {formatMoney(p.pnlBase, ccy, 0)}
                    </td>
                  </tr>
                ))}
                {!analysis.topHoldings.length && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-mute text-sm">
                      Veri yok
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-line text-sm font-medium">Hesap özeti</div>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-wider text-mute">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Hesap</th>
                  <th className="px-4 py-2 text-left font-medium">Tür</th>
                  <th className="px-4 py-2 text-right font-medium">Değer</th>
                  <th className="px-4 py-2 text-right font-medium">PnL</th>
                  <th className="px-4 py-2 text-right font-medium">Adet</th>
                </tr>
              </thead>
              <tbody>
                {analysis.books.map((b) => (
                  <tr key={b.provider} className="border-t border-white/[0.05] hover:bg-white/[0.03]">
                    <td className="px-4 py-2.5 font-medium">{providerLabel(b.provider)}</td>
                    <td className="px-4 py-2.5 text-mute text-xs">{providerKind(b.provider)}</td>
                    <td className="px-4 py-2.5 text-right num">{formatMoney(b.value, ccy, 0)}</td>
                    <td className={`px-4 py-2.5 text-right num ${pnlClass(b.pnl)}`}>{formatMoney(b.pnl, ccy, 0)}</td>
                    <td className="px-4 py-2.5 text-right num text-mute">{b.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-3 border-t border-line grid grid-cols-2 gap-2 text-xs">
            <div className="text-mute">Long · {formatMoney(risk.longExposure, ccy, 0)}</div>
            <div className="text-mute text-right">Short · {formatMoney(risk.shortExposure, ccy, 0)}</div>
            <div className="text-mute">
              En iyi · <span className={pnlClass(risk.bestPnl)}>{formatMoney(risk.bestPnl, ccy, 0)}</span>
            </div>
            <div className="text-mute text-right">
              En kötü · <span className={pnlClass(risk.worstPnl)}>{formatMoney(risk.worstPnl, ccy, 0)}</span>
            </div>
          </div>
        </section>
      </div>

      {analysis.insights.length > 0 && (
        <section className="panel rounded-2xl p-5">
          <h2 className="text-sm font-medium mb-3">Öne çıkanlar</h2>
          <ul className="space-y-2">
            {analysis.insights.map((t) => (
              <li key={t} className="text-sm text-mute flex gap-2">
                <span className="text-accent shrink-0">·</span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="text-xs text-mute">
        Açık pozisyon: {positions.filter((p) => !["USDT", "USDC", "FDUSD"].includes(p.asset)).length} ·{" "}
        <Link to="/positions" className="text-accent hover:underline">
          Pozisyonlar
        </Link>
        {" · "}
        <Link to="/positions/closed" className="text-accent hover:underline">
          Kapananlar
        </Link>
      </div>
    </div>
  );
}

function analyzePortfolio(data: PortfolioPayload) {
  const { positions, summary, risk, allocations, cashBalances = [] } = data;
  const open = positions.filter((p) => !["USDT", "USDC", "FDUSD", "BUSD"].includes(p.asset));
  const total = summary.totalValue || 1;

  const sortedByPnl = [...open].sort((a, b) => b.pnlBase - a.pnlBase);
  const winners = sortedByPnl.filter((p) => p.pnlBase > 0).slice(0, 5);
  const losers = [...sortedByPnl].filter((p) => p.pnlBase < 0).reverse().slice(0, 5);

  const topHoldings = [...open]
    .sort((a, b) => b.valueBase - a.valueBase)
    .slice(0, 8)
    .map((p) => ({ ...p, sharePct: (p.valueBase / total) * 100 }));

  const pnlBars = [...open]
    .sort((a, b) => Math.abs(b.pnlBase) - Math.abs(a.pnlBase))
    .slice(0, 8)
    .map((p) => ({ name: p.asset, pnl: Math.round(p.pnlBase) }))
    .reverse();

  const fxEligible = open.filter((p) => p.entryFxTry && p.entryFxTry > 0);
  const weightSum = fxEligible.reduce((s, p) => s + Math.max(p.investedUsd ?? 0, 0.01), 0) || 1;
  const avgEntryFx =
    fxEligible.reduce((s, p) => s + (p.entryFxTry ?? 0) * Math.max(p.investedUsd ?? 0, 0.01), 0) / weightSum;
  const avgFxChange =
    fxEligible.reduce((s, p) => s + (p.fxChangePct ?? 0) * Math.max(p.investedUsd ?? 0, 0.01), 0) / weightSum;

  const fxRows = [...open]
    .filter((p) => p.pnlUsdPercent != null || p.fxChangePct != null)
    .sort((a, b) => Math.abs(b.fxChangePct ?? 0) - Math.abs(a.fxChangePct ?? 0))
    .slice(0, 10)
    .map((p) => ({
      id: p.id,
      asset: p.asset,
      entryFx: p.entryFxTry ?? 0,
      fxChange: p.fxChangePct ?? 0,
      usdPct: p.pnlUsdPercent ?? 0,
    }));

  const cashByProvider = new Map(cashBalances.map((c) => [c.provider, c.amountBase]));
  const books = groupByProvider(open).map((g) => {
    const cash = cashByProvider.get(g.provider) ?? 0;
    return {
      provider: g.provider,
      value: g.value + cash,
      pnl: g.pnl,
      count: g.count,
    };
  });
  for (const c of cashBalances) {
    if (books.some((b) => b.provider === c.provider)) continue;
    if (c.amountBase <= 0) continue;
    books.push({ provider: c.provider, value: c.amountBase, pnl: 0, count: 0 });
  }

  const markets =
    allocations.markets ??
    (() => {
      const map = new Map<string, number>();
      for (const p of positions) {
        const kind = providerKind(p.provider);
        map.set(kind, (map.get(kind) ?? 0) + p.valueBase);
      }
      const cash = cashBalances.reduce((s, c) => s + c.amountBase, 0);
      if (cash > 0) map.set("Nakit", (map.get("Nakit") ?? 0) + cash);
      const t = [...map.values()].reduce((s, v) => s + v, 0) || 1;
      return [...map.entries()]
        .map(([name, value]) => ({ name, value, pct: (value / t) * 100 }))
        .sort((a, b) => b.value - a.value);
    })();

  const insights: string[] = [];
  if (risk.concentrationPct >= 40 && risk.largestPosition) {
    insights.push(
      `${risk.largestPosition.asset} portföyün %${risk.concentrationPct.toFixed(0)}’ini oluşturuyor — konsantrasyon yüksek.`,
    );
  }
  if ((summary.usdReturnPct ?? 0) > 0 && summary.unrealizedPnl < 0) {
    insights.push("USD bazında kârdasın ama TRY’de eksi görünüyor olabilir; kur etkisi kontrol et.");
  }
  if ((summary.usdReturnPct ?? 0) < 0 && summary.unrealizedPnl > 0) {
    insights.push("TRY’de artı görünüyor; bir kısmı kur yükselişinden geliyor olabilir.");
  }
  if (avgFxChange > 3) {
    insights.push(`Alımdan bu yana ortalama kur ~${formatPct(avgFxChange)} değişti.`);
  }
  if (risk.stablecoinPct < 5 && summary.cash < summary.totalValue * 0.02) {
    insights.push("Nakit / stable tampon düşük — volatiliteye karşı zayıf kalabilir.");
  }
  if (winners[0] && losers[0]) {
    insights.push(
      `En iyi: ${winners[0].asset} (${formatMoney(winners[0].pnlBase, summary.currency, 0)}) · En kötü: ${losers[0].asset} (${formatMoney(losers[0].pnlBase, summary.currency, 0)}).`,
    );
  }
  const marketTop = markets[0];
  if (marketTop && marketTop.pct >= 60) {
    insights.push(`Portföyün %${marketTop.pct.toFixed(0)}’i ${marketTop.name} tarafında.`);
  }

  return {
    winners,
    losers,
    topHoldings,
    pnlBars,
    avgEntryFx,
    avgFxChange,
    fxRows,
    books,
    markets,
    insights,
  };
}

function Tile({ label, value, n }: { label: string; value: string; n?: number }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-900/80 p-3">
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
  const chart = useMemo(() => rows.filter((r) => r.value > 0).slice(0, 7), [rows]);
  return (
    <div className="panel rounded-2xl p-5">
      <h3 className="text-sm font-medium mb-3">{title}</h3>
      <div className="h-40">
        {chart.length ? (
          <ResponsiveContainer>
            <PieChart>
              <Pie data={chart} dataKey="value" nameKey="name" innerRadius={42} outerRadius={64} paddingAngle={2}>
                {chart.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v: number) => formatMoney(v, currency, 0)} />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full grid place-items-center text-xs text-mute">Veri yok</div>
        )}
      </div>
      <ul className="space-y-1 text-xs mt-1">
        {rows.slice(0, 6).map((r, i) => (
          <li key={r.name} className="flex justify-between gap-2">
            <span className="flex items-center gap-2 truncate">
              <span className="h-2 w-2 rounded-full shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
              {r.name}
            </span>
            <span className="num text-mute shrink-0">{r.pct.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
