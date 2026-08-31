import { useCallback, useEffect } from "react";
import { api } from "../lib/api";
import { usePortfolioStore, type PortfolioPayload, type PositionRow } from "../stores/app";

type DailyPayload = {
  todayPnl: number;
  dailyChangePct: number;
  dayStartValue: number;
  positions: { id: string; dayChangePct: number | null; dayPnlBase: number | null }[];
};

/** Portföyü hızlı yükle; günlük getiriyi arkadan birleştir */
export function usePortfolioData() {
  const data = usePortfolioStore((s) => s.data);
  const setData = usePortfolioStore((s) => s.setData);

  const mergeDaily = useCallback((daily: DailyPayload) => {
    const cur = usePortfolioStore.getState().data;
    if (!cur) return;
    const map = new Map(daily.positions.map((p) => [p.id, p]));
    setData({
      ...cur,
      summary: {
        ...cur.summary,
        todayPnl: daily.todayPnl,
        dailyChangePct: daily.dailyChangePct,
        dayStartValue: daily.dayStartValue,
      },
      positions: cur.positions.map((p: PositionRow) => {
        const d = map.get(p.id);
        if (!d) return p;
        return { ...p, dayChangePct: d.dayChangePct, dayPnlBase: d.dayPnlBase };
      }),
    });
  }, [setData]);

  const load = useCallback(() => {
    void api<PortfolioPayload>("/api/portfolio")
      .then((payload) => {
        setData(payload);
        void api<DailyPayload>("/api/portfolio/daily").then(mergeDaily).catch(() => undefined);
      })
      .catch(() => undefined);
  }, [setData, mergeDaily]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, load };
}
