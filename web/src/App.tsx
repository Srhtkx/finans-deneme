import { Navigate, Route, Routes } from "react-router-dom";
import { useEffect, useState } from "react";
import { AppShell } from "./layout/AppShell";
import { DashboardPage } from "./pages/DashboardPage";
import { PortfolioPage, PositionsPage } from "./pages/PortfolioPage";
import { PositionDetailPage } from "./pages/PositionDetailPage";
import { ClosedPositionsPage } from "./pages/ClosedPositionsPage";
import { TransactionsPage } from "./pages/TransactionsPage";
import { MarketsPage } from "./pages/MarketsPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { AlertsPage } from "./pages/AlertsPage";
import { ConnectionsPage } from "./pages/ConnectionsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { LoginPage } from "./pages/LoginPage";
import { api, getToken } from "./lib/api";
import { useAuthStore } from "./stores/app";

export default function App() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [boot, setBoot] = useState(true);

  useEffect(() => {
    if (!getToken()) {
      setBoot(false);
      return;
    }
    api<NonNullable<typeof user>>("/api/auth/me")
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setBoot(false));
  }, [setUser]);

  if (boot) {
    return (
      <div className="min-h-screen grid place-items-center">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/10 text-accent grid place-items-center shadow-glow">
            <span className="display font-extrabold text-lg">Æ</span>
          </div>
          <div className="display mt-4 text-sm tracking-[0.35em] text-white/80">
            AETHER
          </div>
          <div className="mt-3 h-0.5 w-24 mx-auto overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-1/2 bg-accent animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/" /> : <LoginPage />}
      />
      <Route element={user ? <AppShell /> : <Navigate to="/login" />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/portfolio" element={<PortfolioPage />} />
        <Route path="/positions" element={<PositionsPage />} />
        <Route path="/positions/closed" element={<ClosedPositionsPage />} />
        <Route path="/positions/:id" element={<PositionDetailPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/markets" element={<MarketsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/connections" element={<ConnectionsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
    </Routes>
  );
}
