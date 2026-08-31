import { create } from "zustand";
import type { Ticker } from "@portfolio/shared";

interface PriceState {
  prices: Record<string, Ticker>;
  setTicker: (t: Ticker) => void;
}

export const usePriceStore = create<PriceState>((set) => ({
  prices: {},
  setTicker: (t) =>
    set((s) => {
      const key = `${t.provider}:${t.symbol}`;
      const prev = s.prices[key] ?? s.prices[t.symbol];
      if (prev && prev.last === t.last && prev.bid === t.bid && prev.provider === t.provider) return s;
      return { prices: { ...s.prices, [t.symbol]: t, [key]: t } };
    }),
}));

export function useTicker(symbol: string, provider?: string) {
  return usePriceStore((s) => (provider ? s.prices[`${provider}:${symbol}`] : undefined) ?? s.prices[symbol]);
}

interface LiveState {
  status: "live" | "reconnecting" | "offline";
  lastMessageAt: number;
  setStatus: (s: LiveState["status"]) => void;
  touch: () => void;
}

export const useLiveStore = create<LiveState>((set) => ({
  status: "offline",
  lastMessageAt: Date.now(),
  setStatus: (status) => set({ status }),
  touch: () => set({ lastMessageAt: Date.now() }),
}));

export interface PositionRow {
  id: string;
  provider: string;
  symbol: string;
  asset: string;
  quoteAsset: string;
  positionType: string;
  side: string;
  quantity: number;
  averageEntryPrice: number;
  currentPrice: number;
  investedAmount: number;
  currentValue: number;
  unrealizedPnl: number;
  realizedPnl: number;
  pnlPercent: number;
  leverage: number;
  liquidationPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  isManual: boolean;
  valueBase: number;
  investedBase: number;
  pnlBase: number;
  entryFxTry?: number | null;
  fxTry?: number;
  investedUsd?: number;
  valueUsd?: number;
  pnlUsd?: number;
  pnlUsdPercent?: number;
  fxChangePct?: number;
  dayChangePct?: number | null;
  dayPnlBase?: number | null;
  notes?: string | null;
}

export interface PortfolioPayload {
  summary: {
    currency: string;
    totalValue: number;
    invested: number;
    unrealizedPnl: number;
    realizedPnl: number;
    taxPaid: number;
    commissionPaid: number;
    pnlPercent: number;
    usdPnl?: number;
    usdReturnPct?: number;
    fxTry?: number;
    todayPnl: number;
    weekPnl: number;
    monthPnl: number;
    cash: number;
    openPositions: number;
    dailyChangePct: number;
    dayStartValue?: number;
    totalReturnPct: number;
    lastUpdated: number;
    fx: { USD: number; TRY: number; EUR: number; GBP: number };
  };
  positions: PositionRow[];
  cashBalances?: {
    id: string;
    provider: string;
    amount: number;
    currency: string;
    note: string | null;
    amountBase: number;
    updatedAt: string;
  }[];
  allocations: {
    assets: { name: string; value: number; pct: number }[];
    exchanges: { name: string; value: number; pct: number }[];
    markets?: { name: string; value: number; pct: number }[];
  };
  risk: {
    score: number;
    level: "LOW" | "MEDIUM" | "HIGH";
    largestPosition: { asset: string; value: number; pct: number } | null;
    concentrationPct: number;
    longExposure: number;
    shortExposure: number;
    netExposure: number;
    stablecoinPct: number;
    leverage: number;
    openPositions: number;
    bestPnl: number;
    worstPnl: number;
    dailyMaxLoss: number;
    explanation: string;
    factors?: { id: string; label: string; points: number; max: number; detail: string }[];
  };
  connections: {
    id: string;
    provider: string;
    status: string;
    lastSuccessAt: string | null;
    lastError: string | null;
  }[];
  providerStatus: { provider: string; status: string; lastSuccessAt: string | null; lastError: string | null; lastMessage: string | null }[];
}

interface PortfolioState {
  data: PortfolioPayload | null;
  setData: (d: PortfolioPayload) => void;
}

export const usePortfolioStore = create<PortfolioState>((set) => ({
  data: null,
  setData: (data) => set({ data }),
}));

interface AuthState {
  user: { id: string; email: string; displayName: string; baseCurrency: string; costMethod: string } | null;
  setUser: (u: AuthState["user"]) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
}));
