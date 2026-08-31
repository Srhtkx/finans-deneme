import { useEffect, useState } from "react";
import { api } from "../lib/api";

interface Alert {
  id: string;
  name: string;
  kind: string;
  symbol: string | null;
  operator: string;
  threshold: number;
  channel: string;
  enabled: boolean;
}

export function AlertsPage() {
  const [rows, setRows] = useState<Alert[]>([]);
  const [form, setForm] = useState({ name: "BTC > $120,000", kind: "PRICE", symbol: "BTC/USDT", operator: ">", threshold: 120000, channel: "BROWSER" });

  const load = () => void api<Alert[]>("/api/alerts").then(setRows);
  useEffect(() => {
    load();
    void Notification.requestPermission();
  }, []);

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="display text-2xl font-bold">Alarmlar</h1>
      <form
        className="panel rounded-2xl p-5 grid md:grid-cols-2 gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          await api("/api/alerts", { method: "POST", body: JSON.stringify({ ...form, threshold: Number(form.threshold) }) });
          load();
        }}
      >
        <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className="field" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
          <option value="PRICE">Fiyat</option>
          <option value="POSITION_PNL_PCT">Pozisyon PnL %</option>
          <option value="PORTFOLIO_VALUE">Portföy değeri</option>
        </select>
        <input className="field" value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })} placeholder="BTC/USDT" />
        <div className="flex gap-2">
          <select className="field" value={form.operator} onChange={(e) => setForm({ ...form, operator: e.target.value })}>
            <option value=">">{">"}</option>
            <option value="<">{"<"}</option>
          </select>
          <input type="number" className="field flex-1" value={form.threshold} onChange={(e) => setForm({ ...form, threshold: Number(e.target.value) })} />
        </div>
        <select className="field" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
          <option value="BROWSER">Browser</option>
          <option value="EMAIL" disabled>Email (yakında)</option>
          <option value="TELEGRAM" disabled>Telegram (yakında)</option>
          <option value="DISCORD" disabled>Discord (yakında)</option>
        </select>
        <button className="btn-primary">Alarm oluştur</button>
      </form>
      <div className="space-y-2">
        {rows.map((a) => (
          <div key={a.id} className="rounded-xl border border-white/[0.06] bg-ink-900/80 px-4 py-3 flex justify-between text-sm">
            <div>
              <div>{a.name}</div>
              <div className="text-xs text-mute">{a.kind} {a.symbol} {a.operator} {a.threshold} · {a.channel}</div>
            </div>
            <button className="text-loss text-xs" onClick={async () => { await api(`/api/alerts/${a.id}`, { method: "DELETE" }); load(); }}>Sil</button>
          </div>
        ))}
      </div>
    </div>
  );
}
