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

  if (boot) return <div className="min-h-screen grid place-items-center text-mute">Aether</div>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" /> : <LoginPage />} />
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
