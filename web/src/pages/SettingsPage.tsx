import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuthStore } from "../stores/app";

export function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [form, setForm] = useState({
    displayName: user?.displayName ?? "",
    baseCurrency: user?.baseCurrency ?? "TRY",
    costMethod: user?.costMethod ?? "FIFO",
  });
  const [msg, setMsg] = useState("");

  return (
    <div className="space-y-6 max-w-xl">
      <h1 className="text-xl font-semibold">Ayarlar</h1>
      <form
        className="rounded-2xl border border-line bg-ink-900 p-5 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const u = await api<NonNullable<typeof user>>("/api/settings", { method: "PATCH", body: JSON.stringify(form) });
          setUser(u);
          setMsg("Kaydedildi");
        }}
      >
        <label className="block text-sm">
          Görünen ad
          <input className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        </label>
        <label className="block text-sm">
          Ana para birimi
          <select className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2" value={form.baseCurrency} onChange={(e) => setForm({ ...form, baseCurrency: e.target.value })}>
            {["TRY", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          Maliyet yöntemi
          <select className="mt-1 w-full bg-ink-800 border border-line rounded-lg px-3 py-2" value={form.costMethod} onChange={(e) => setForm({ ...form, costMethod: e.target.value })}>
            <option>FIFO</option>
            <option>LIFO</option>
          </select>
        </label>
        <button className="rounded-lg bg-accent/20 text-accent px-4 py-2 text-sm">Kaydet</button>
        {msg && <div className="text-xs text-gain">{msg}</div>}
      </form>

      <div className="rounded-2xl border border-line bg-ink-900 p-5 text-sm text-mute">
        Manuel pozisyon eklemek veya silmek için <Link className="text-accent" to="/portfolio">Portföy</Link> sayfasındaki
        “+ Pozisyon ekle” ve “Sat” kullan. Kapanan kâr/zararlar “Kapananlar” sayfasında tutulur.
      </div>
    </div>
  );
}
