import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatMoney, formatPct, formatUsd, pnlClass } from "../lib/format";
import { CandleChart } from "../components/CandleChart";
import { Loading } from "../components/Loading";
import { ClosePositionModal } from "../components/ClosePositionModal";
import { EditPositionModal } from "../components/EditPositionModal";
import { PriceCell } from "../components/PriceCell";
import type { PositionRow } from "../stores/app";
import { useAuthStore, usePortfolioStore } from "../stores/app";

export function PositionDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [pos, setPos] = useState<PositionRow | null>(null);
  const [candles, setCandles] = useState<{ time: number; open: number; high: number; low: number; close: number }[]>([]);
  const [err, setErr] = useState("");
  const [sellOpen, setSellOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const ccy = useAuthStore((s) => s.user?.baseCurrency ?? "TRY");
  const liveFx = usePortfolioStore((s) => s.data?.summary.fx?.TRY ?? s.data?.summary.fxTry ?? 0);

  useEffect(() => {
    if (!id) return;
    void api<PositionRow>(`/api/positions/${id}`).then(setPos).catch((e) => setErr((e as Error).message));
    void api<{ candles: typeof candles }>(`/api/positions/${id}/candles?interval=1h`).then((r) => setCandles(r.candles));
  }, [id]);

  if (!pos) return err ? <div className="text-loss text-sm">{err}</div> : <Loading />;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs text-mute uppercase tracking-widest">{pos.provider}</div>
          <h1 className="display text-3xl font-bold mt-1">{pos.symbol}</h1>
          <div className="text-mute">{pos.positionType} · {pos.side} {pos.leverage > 1 ? `· ${pos.leverage}x` : ""}</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setEditOpen(true)}
          >
            Düzenle
          </button>
          <button type="button" className="btn-primary" onClick={() => setSellOpen(true)}>
            Sat / Kapat
          </button>
        </div>
      </div>
      {err && <div className="text-xs text-loss">{err}</div>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Fact label="Entry" value={formatUsd(pos.averageEntryPrice, 2)} />
        <Fact label="Current" value={<PriceCell symbol={pos.symbol} fallback={pos.currentPrice} provider={pos.provider} />} />
        <Fact label="Quantity" value={`${pos.quantity} ${pos.asset}`} />
        <Fact label="Position Value" value={formatMoney(pos.valueBase, ccy, 0)} />
        <Fact label="PnL" value={formatMoney(pos.pnlBase, ccy, 0)} n={pos.pnlBase} />
        <Fact label="PnL %" value={formatPct(pos.pnlPercent)} n={pos.pnlPercent} />
        {pos.pnlUsd != null && (
          <Fact
            label="USD PnL"
            value={`$${pos.pnlUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })} · ${formatPct(pos.pnlUsdPercent ?? 0)}`}
            n={pos.pnlUsd}
          />
        )}
        {liveFx > 0 && (
          <Fact label="Anlık kur" value={`$1 = ₺${liveFx.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`} />
        )}
        <Fact
          label="Alım kuru"
          value={
            pos.entryFxTry && pos.entryFxTry > 0
              ? `$1 = ₺${pos.entryFxTry.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`
              : "—"
          }
        />
        {pos.stopLoss ? <Fact label="Stop Loss" value={formatUsd(pos.stopLoss)} /> : null}
        {pos.takeProfit ? <Fact label="Take Profit" value={formatUsd(pos.takeProfit)} /> : null}
        {pos.notes ? <Fact label="Not" value={pos.notes} /> : null}
      </div>
      <CandleChart
        candles={candles}
        entry={pos.averageEntryPrice}
        stopLoss={pos.stopLoss}
        takeProfit={pos.takeProfit}
        current={pos.currentPrice}
      />
      {sellOpen && (
        <ClosePositionModal
          position={pos}
          currency={ccy}
          onClose={() => setSellOpen(false)}
          onDone={() => nav("/positions/closed")}
        />
      )}
      {editOpen && (
        <EditPositionModal
          position={pos}
          liveFx={liveFx}
          onClose={() => setEditOpen(false)}
          onSaved={(u) => setPos(u)}
        />
      )}
    </div>
  );
}

function Fact({ label, value, n }: { label: string; value: ReactNode; n?: number }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-900/80 p-4">
      <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`mt-1 num ${n != null ? pnlClass(n) : ""}`}>{value}</div>
    </div>
  );
}
