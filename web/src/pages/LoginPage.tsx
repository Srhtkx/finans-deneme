import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, setToken } from "../lib/api";
import { useAuthStore } from "../stores/app";

export function LoginPage() {
  const nav = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);
  const [email, setEmail] = useState("demo@local");
  const [password, setPassword] = useState("demo");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function enter(path: string, body?: unknown) {
    setErr("");
    setBusy(true);
    try {
      const res = await api<{ token: string; user: NonNullable<ReturnType<typeof useAuthStore.getState>["user"]> }>(path, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      setToken(res.token);
      setUser(res.user);
      nav("/");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen relative grid place-items-center px-4 overflow-hidden">
      <div className="pointer-events-none absolute inset-0 grid-fade opacity-70" />
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-[420px] w-[720px] rounded-full bg-accent/15 blur-[90px]" />

      <div className="relative w-full max-w-[400px] panel rounded-2xl p-7 enter">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-accent/10 text-accent grid place-items-center shadow-glow">
            <span className="display font-extrabold">Æ</span>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-[0.32em] text-accent">Aether</div>
            <h1 className="display text-2xl font-bold leading-tight">Portfolio</h1>
          </div>
        </div>
        <p className="text-sm text-mute mt-3 leading-relaxed">
          Kripto, BIST ve TEFAS’ı tek ekranda izle. Emir yok — sadece okuma.
        </p>
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enter("/api/auth/login", { email, password });
          }}
        >
          <label className="block text-[11px] uppercase tracking-wider text-mute">
            E-posta
            <input
              className="field mt-1.5"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
            />
          </label>
          <label className="block text-[11px] uppercase tracking-wider text-mute">
            Şifre
            <input
              type="password"
              className="field mt-1.5"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          {err && <div className="text-xs text-loss">{err}</div>}
          <button className="btn-primary w-full py-2.5 disabled:opacity-60" disabled={busy}>
            {busy ? "Giriş…" : "Giriş yap"}
          </button>
        </form>
        <button
          className="w-full mt-3 text-sm text-mute hover:text-white transition"
          onClick={() => enter("/api/auth/demo")}
          disabled={busy}
        >
          Demo ile devam et →
        </button>
      </div>
    </div>
  );
}
