import { useEffect, useRef } from "react";
import { getToken } from "../lib/api";
import { useLiveStore, usePriceStore } from "../stores/app";
import type { Ticker } from "@portfolio/shared";

/**
 * Canlı ticker WS. Portföy yenilemesi sadece sync/trade gibi olaylarda ve debounce ile.
 * Fiyat tick'lerinde full portfolio refetch YAPILMAZ (yavaş + loading takılır).
 */
export function useLiveSocket(onPortfolio?: () => void, onAlert?: (a: { name: string; current: number }) => void) {
  const onPortfolioRef = useRef(onPortfolio);
  const onAlertRef = useRef(onAlert);
  onPortfolioRef.current = onPortfolio;
  onAlertRef.current = onAlert;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let closed = false;
    let attempt = 0;
    let ping: number | undefined;
    let portfolioTimer: number | undefined;
    let lastPortfolioReload = 0;

    const schedulePortfolioReload = (reason?: string) => {
      if (!onPortfolioRef.current) return;
      if (reason === "price") return; // fiyat zaten ticker ile geliyor
      const now = Date.now();
      const wait = Math.max(0, 4_000 - (now - lastPortfolioReload));
      if (portfolioTimer) window.clearTimeout(portfolioTimer);
      portfolioTimer = window.setTimeout(() => {
        lastPortfolioReload = Date.now();
        onPortfolioRef.current?.();
      }, wait);
    };

    const connect = () => {
      if (closed) return;
      useLiveStore.getState().setStatus(attempt === 0 ? "live" : "reconnecting");
      const proto = location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${proto}://${location.host}/ws`);
      ws.onopen = () => {
        attempt = 0;
        useLiveStore.getState().setStatus("live");
        const token = getToken();
        if (token) ws?.send(JSON.stringify({ type: "auth", token }));
        ping = window.setInterval(() => ws?.send(JSON.stringify({ type: "ping" })), 15_000);
      };
      ws.onmessage = (ev) => {
        useLiveStore.getState().touch();
        const msg = JSON.parse(String(ev.data)) as { type: string; payload: unknown };
        if (msg.type === "ticker") usePriceStore.getState().setTicker(msg.payload as Ticker);
        if (msg.type === "portfolio") {
          const reason = (msg.payload as { reason?: string } | null)?.reason;
          schedulePortfolioReload(reason);
        }
        if (msg.type === "alert") {
          const a = msg.payload as { name: string; current: number };
          onAlertRef.current?.(a);
          if (Notification.permission === "granted") {
            new Notification(a.name, { body: `Değer: ${a.current}` });
          }
        }
      };
      ws.onclose = () => {
        if (ping) clearInterval(ping);
        if (closed) return;
        useLiveStore.getState().setStatus("reconnecting");
        const wait = Math.min(1000 * 2 ** attempt++, 15_000);
        setTimeout(connect, wait);
      };
      ws.onerror = () => ws?.close();
    };

    connect();
    return () => {
      closed = true;
      if (ping) clearInterval(ping);
      if (portfolioTimer) window.clearTimeout(portfolioTimer);
      ws?.close();
    };
  }, []);
}
