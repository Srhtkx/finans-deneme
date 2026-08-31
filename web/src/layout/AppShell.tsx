import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Bell,
  CandlestickChart,
  CircleCheck,
  LayoutDashboard,
  Link2,
  LineChart,
  ListOrdered,
  PieChart,
  Settings,
  Wallet,
} from "lucide-react";
import { useAuthStore, useLiveStore } from "../stores/app";
import { timeAgo } from "../lib/format";
import { useEffect, useState } from "react";
import { api, clearToken } from "../lib/api";

const links = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/portfolio", label: "Portföy", icon: Wallet },
  { to: "/positions", label: "Pozisyonlar", icon: ListOrdered },
  { to: "/positions/closed", label: "Kapananlar", icon: CircleCheck },
  { to: "/transactions", label: "İşlemler", icon: ListOrdered },
  { to: "/markets", label: "Piyasalar", icon: CandlestickChart },
  { to: "/analytics", label: "Analiz", icon: PieChart },
  { to: "/alerts", label: "Alarmlar", icon: Bell },
  { to: "/connections", label: "Bağlantılar", icon: Link2 },
  { to: "/settings", label: "Ayarlar", icon: Settings },
];

export function AppShell() {
  const live = useLiveStore();
  const user = useAuthStore((s) => s.user);
  const nav = useNavigate();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="min-h-screen flex bg-ink-950">
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-line bg-ink-900">
        <div className="px-5 py-5 flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-accent/15 text-accent grid place-items-center">
            <LineChart size={16} />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide">AETHER</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-mute">Portfolio</div>
          </div>
        </div>
        <nav className="px-3 flex-1 space-y-0.5">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === "/" || l.to === "/positions"}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${
                  isActive ? "bg-ink-800 text-white" : "text-mute hover:text-white hover:bg-ink-850"
                }`
              }
            >
              <l.icon size={16} />
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 text-xs text-mute">
          {user?.displayName}
          <div className="text-[10px] mt-1">READ ONLY</div>
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 border-b border-line flex items-center justify-between px-4 md:px-6 bg-ink-900/70 backdrop-blur">
          <div className="text-sm text-mute md:hidden">Aether</div>
          <LiveBadge status={live.status} last={live.lastMessageAt} />
          <button
            className="text-xs text-mute hover:text-white"
            onClick={async () => {
              await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
              clearToken();
              nav("/login");
            }}
          >
            Çıkış
          </button>
        </header>
        <nav className="md:hidden flex gap-2 overflow-x-auto px-3 py-2 border-b border-line text-xs">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.to === "/" || l.to === "/positions"} className={({ isActive }) => isActive ? "text-white" : "text-mute"}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <main className="flex-1 overflow-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function LiveBadge({ status, last }: { status: string; last: number }) {
  const label = status === "live" ? "Live" : status === "reconnecting" ? "Reconnecting..." : "Offline";
  const color = status === "live" ? "bg-gain" : status === "reconnecting" ? "bg-amber-400" : "bg-loss";
  return (
    <div className="flex items-center gap-3 text-xs text-mute">
      <span className="inline-flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${color} ${status === "live" ? "animate-pulse" : ""}`} />
        {label}
      </span>
      <span>Last updated {timeAgo(last)}</span>
    </div>
  );
}
