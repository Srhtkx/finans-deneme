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

  async function enter(path: string, body?: unknown) {
    setErr("");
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
    }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-ink-950 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-ink-900 p-6">
        <div className="text-xs uppercase tracking-[0.25em] text-accent">Aether</div>
        <h1 className="text-2xl font-semibold mt-2">Portfolio</h1>
        <p className="text-sm text-mute mt-1">Çoklu piyasa portföy takip platformu</p>
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enter("/api/auth/login", { email, password });
          }}
        >
          <input className="w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" className="w-full bg-ink-800 border border-line rounded-lg px-3 py-2 text-sm" value={password} onChange={(e) => setPassword(e.target.value)} />
          {err && <div className="text-xs text-loss">{err}</div>}
          <button className="w-full rounded-lg bg-accent/20 text-accent py-2 text-sm">Giriş</button>
        </form>
        <button className="w-full mt-3 text-sm text-mute hover:text-white" onClick={() => enter("/api/auth/demo")}>
          Demo ile devam et
        </button>
      </div>
    </div>
  );
}
