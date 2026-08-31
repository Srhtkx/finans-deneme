import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  CandlestickChart,
  CircleCheck,
  LayoutDashboard,
  Link2,
  ListOrdered,
  LogOut,
  MoreHorizontal,
  PieChart,
  Settings,
  Wallet,
} from "lucide-react";
import { useAuthStore, useLiveStore, usePriceStore } from "../stores/app";
import { formatPct, formatPrice, pnlClass, timeAgo } from "../lib/format";
import { useEffect, useMemo, useState } from "react";
import { api, clearToken } from "../lib/api";

const groups = [
  {
    label: "İzleme",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard },
      { to: "/markets", label: "Piyasalar", icon: CandlestickChart },
      { to: "/analytics", label: "Analiz", icon: PieChart },
    ],
  },
  {
    label: "Portföy",
    items: [
      { to: "/portfolio", label: "Portföy", icon: Wallet },
      { to: "/positions", label: "Pozisyonlar", icon: ListOrdered },
      { to: "/positions/closed", label: "Kapananlar", icon: CircleCheck },
      { to: "/transactions", label: "İşlemler", icon: ListOrdered },
    ],
  },
  {
    label: "Sistem",
    items: [
      { to: "/alerts", label: "Alarmlar", icon: Bell },
      { to: "/connections", label: "Bağlantılar", icon: Link2 },
      { to: "/settings", label: "Ayarlar", icon: Settings },
    ],
  },
];

const mobilePrimary = [
  { to: "/", label: "Özet", icon: LayoutDashboard, end: true },
  { to: "/portfolio", label: "Portföy", icon: Wallet, end: false },
  { to: "/markets", label: "Piyasa", icon: CandlestickChart, end: false },
  { to: "/analytics", label: "Analiz", icon: PieChart, end: false },
];

const allLinks = groups.flatMap((g) => g.items);

export function AppShell() {
  const live = useLiveStore();
  const user = useAuthStore((s) => s.user);
  const nav = useNavigate();
  const loc = useLocation();
  const [more, setMore] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setMore(false);
  }, [loc.pathname]);

  return (
    <div className="min-h-screen flex bg-transparent">
      <aside className="hidden md:flex w-[232px] shrink-0 flex-col border-r border-white/[0.06] bg-ink-900/70 backdrop-blur-xl">
        <div className="px-5 py-6 flex items-center gap-3">
          <Logo />
          <div>
            <div className="display text-[15px] font-bold tracking-[0.18em] leading-none">
              DENEME
            </div>
            <div className="text-[10px] uppercase tracking-[0.28em] text-mute mt-1">
              Portfolio
            </div>
          </div>
        </div>
        <nav className="px-3 flex-1 space-y-5 overflow-auto pb-4">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="px-3 mb-1.5 text-[10px] uppercase tracking-[0.22em] text-mute/70">
                {g.label}
              </div>
              <div className="space-y-0.5">
                {g.items.map((l) => (
                  <NavLink
                    key={l.to}
                    to={l.to}
                    end={l.to === "/" || l.to === "/positions"}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition ${
                        isActive
                          ? "bg-white/[0.06] text-white"
                          : "text-mute hover:text-white hover:bg-white/[0.03]"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent" />
                        )}
                        <l.icon
                          size={15}
                          className={isActive ? "text-accent" : "opacity-70"}
                        />
                        {l.label}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="p-4 border-t border-white/[0.06]">
          <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] px-3 py-2.5">
            <div className="h-8 w-8 rounded-full bg-accent/15 text-accent grid place-items-center text-[11px] font-semibold">
              {(user?.displayName ?? "A").slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">
                {user?.displayName}
              </div>
              <div className="text-[10px] text-mute tracking-wider">
                READ ONLY
              </div>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col pb-16 md:pb-0">
        <header className="h-14 border-b border-white/[0.06] flex items-center gap-4 px-4 md:px-6 bg-ink-900/50 backdrop-blur-xl">
          <div className="md:hidden flex items-center gap-2">
            <Logo small />
            <span className="display text-sm font-bold tracking-widest">
              AETHER
            </span>
          </div>
          <TickerTape />
          <div className="ml-auto flex items-center gap-4">
            <LiveBadge status={live.status} last={live.lastMessageAt} />
            <button
              className="hidden sm:inline-flex items-center gap-1.5 text-xs text-mute hover:text-white transition"
              onClick={async () => {
                await api("/api/auth/logout", { method: "POST" }).catch(
                  () => undefined,
                );
                clearToken();
                nav("/login");
              }}
            >
              <LogOut size={13} />
              Çıkış
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-auto p-4 md:p-6 enter">
          <Outlet />
        </main>
      </div>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.06] bg-ink-900/90 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5">
          {mobilePrimary.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-2.5 text-[10px] ${isActive ? "text-accent" : "text-mute"}`
              }
            >
              <l.icon size={16} />
              {l.label}
            </NavLink>
          ))}
          <button
            type="button"
            className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] ${more ? "text-accent" : "text-mute"}`}
            onClick={() => setMore((v) => !v)}
          >
            <MoreHorizontal size={16} />
            Daha
          </button>
        </div>
        {more && (
          <div className="px-3 pb-3 grid grid-cols-3 gap-1.5">
            {allLinks
              .filter((l) => !mobilePrimary.some((p) => p.to === l.to))
              .map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.to === "/positions"}
                  className={({ isActive }) =>
                    `rounded-lg px-2 py-2 text-center text-[11px] border ${
                      isActive
                        ? "border-accent/40 text-white bg-white/[0.05]"
                        : "border-white/[0.06] text-mute"
                    }`
                  }
                >
                  {l.label}
                </NavLink>
              ))}
            <button
              type="button"
              className="rounded-lg px-2 py-2 text-center text-[11px] border border-white/[0.06] text-mute"
              onClick={async () => {
                await api("/api/auth/logout", { method: "POST" }).catch(
                  () => undefined,
                );
                clearToken();
                nav("/login");
              }}
            >
              Çıkış
            </button>
          </div>
        )}
      </nav>
    </div>
  );
}

function Logo({ small }: { small?: boolean }) {
  const size = small ? "h-7 w-7" : "h-9 w-9";
  return (
    <div
      className={`${size} rounded-xl bg-accent/10 text-accent grid place-items-center shadow-glow relative`}
    >
      <span className="display font-extrabold text-[13px] leading-none">Æ</span>
      <span className="absolute inset-0 rounded-xl ring-1 ring-accent/25" />
    </div>
  );
}

function TickerTape() {
  const prices = usePriceStore((s) => s.prices);
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return Object.values(prices).filter((t) => {
      if (seen.has(t.symbol)) return false;
      seen.add(t.symbol);
      return t.last > 0;
    });
  }, [prices]);

  if (rows.length < 3) return <div className="hidden lg:block flex-1" />;

  const loop = [...rows, ...rows];
  return (
    <div className="hidden lg:block flex-1 min-w-0 overflow-hidden mask-fade">
      <div className="ticker-track flex w-max gap-6 pr-6">
        {loop.map((t, i) => (
          <span
            key={`${t.symbol}-${i}`}
            className="inline-flex items-center gap-2 text-[11px] whitespace-nowrap"
          >
            <span className="text-mute">
              {t.symbol.replace("/USDT", "").replace("/TRY", "")}
            </span>
            <span className="num text-white/90">
              {formatPrice(t.symbol, t.last)}
            </span>
            <span className={`num ${pnlClass(t.change24h)}`}>
              {formatPct(t.change24h)}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

function LiveBadge({ status, last }: { status: string; last: number }) {
  const label =
    status === "live"
      ? "Live"
      : status === "reconnecting"
        ? "Yeniden…"
        : "Offline";
  const color =
    status === "live"
      ? "bg-gain"
      : status === "reconnecting"
        ? "bg-amber-400"
        : "bg-loss";
  return (
    <div className="flex items-center gap-3 text-[11px] text-mute shrink-0">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.03] px-2.5 py-1">
        <span
          className={`h-1.5 w-1.5 rounded-full ${color} ${status === "live" ? "live-dot" : ""}`}
        />
        <span className={status === "live" ? "text-gain" : ""}>{label}</span>
      </span>
      <span className="hidden sm:inline">Güncelleme {timeAgo(last)}</span>
    </div>
  );
}
