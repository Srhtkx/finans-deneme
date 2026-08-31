import { useEffect, useRef } from "react";
import { CandlestickData, ColorType, createChart, IChartApi, IPriceLine, ISeriesApi, LineStyle } from "lightweight-charts";

interface Props {
  candles: { time: number; open: number; high: number; low: number; close: number }[];
  entry?: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  current?: number;
}

export function CandleChart({ candles, entry, stopLoss, takeProfit, current }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const linesRef = useRef<IPriceLine[]>([]);

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8b93a7",
        fontFamily: "IBM Plex Mono, ui-monospace, monospace",
      },
      grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.06)" },
      timeScale: { borderColor: "rgba(255,255,255,0.06)", timeVisible: true },
      crosshair: { vertLine: { color: "rgba(94,234,212,0.35)" }, horzLine: { color: "rgba(94,234,212,0.35)" } },
      width: ref.current.clientWidth,
      height: 420,
    });
    const series = chart.addCandlestickSeries({
      upColor: "#3dd68c",
      downColor: "#f07178",
      borderVisible: false,
      wickUpColor: "#3dd68c",
      wickDownColor: "#f07178",
    });
    chartRef.current = chart;
    seriesRef.current = series;
    const ro = new ResizeObserver(() => {
      if (ref.current) chart.applyOptions({ width: ref.current.clientWidth });
    });
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const data: CandlestickData[] = candles.map((c) => ({
      time: c.time as CandlestickData["time"],
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    series.setData(data);
    for (const line of linesRef.current) series.removePriceLine(line);
    linesRef.current = [];
    const add = (price: number | null | undefined, color: string, title: string) => {
      if (!price) return;
      linesRef.current.push(
        series.createPriceLine({ price, color, lineWidth: 1, lineStyle: LineStyle.Dashed, title, axisLabelVisible: true }),
      );
    };
    add(entry, "#e6c36a", "Entry");
    add(stopLoss, "#f07178", "SL");
    add(takeProfit, "#3dd68c", "TP");
    add(current, "#5eead4", "Last");
  }, [candles, entry, stopLoss, takeProfit, current]);

  return <div ref={ref} className="w-full rounded-xl overflow-hidden border border-white/[0.06] bg-ink-900/50" />;
}
