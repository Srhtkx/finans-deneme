export const PROVIDERS = ["binance", "okx", "coingecko", "bist", "tefas", "manual"] as const;
export type ProviderId = (typeof PROVIDERS)[number] | string;

export const POSITION_TYPES = [
  "SPOT",
  "LONG",
  "SHORT",
  "FUTURES",
  "PERPETUAL",
  "OPTION",
  "MANUAL",
] as const;
export type PositionType = (typeof POSITION_TYPES)[number];

export const POSITION_SIDES = ["LONG", "SHORT"] as const;
export type PositionSide = (typeof POSITION_SIDES)[number];

export const COST_METHODS = ["FIFO", "LIFO"] as const;
export type CostMethod = (typeof COST_METHODS)[number];

export const BASE_CURRENCIES = ["TRY", "USD", "EUR", "GBP"] as const;
export type BaseCurrency = (typeof BASE_CURRENCIES)[number];

export const TRANSACTION_TYPES = [
  "BUY",
  "SELL",
  "DEPOSIT",
  "WITHDRAWAL",
  "FEE",
  "TRADE",
  "FUNDING",
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const ALERT_KINDS = [
  "PRICE",
  "POSITION_PNL_PCT",
  "PORTFOLIO_VALUE",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const STABLECOINS = new Set([
  "USDT",
  "USDC",
  "BUSD",
  "FDUSD",
  "TUSD",
  "DAI",
  "USDD",
  "USD",
]);

export interface Ticker {
  symbol: string;
  provider: string;
  bid: number;
  ask: number;
  last: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  timestamp: number;
  fallbackFrom?: string;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface NormalizedBalance {
  asset: string;
  free: number;
  locked: number;
  total: number;
}

export interface NormalizedPosition {
  provider: string;
  symbol: string;
  asset: string;
  quoteAsset: string;
  positionType: PositionType;
  side: PositionSide;
  quantity: number;
  averageEntryPrice: number;
  currentPrice: number;
  leverage: number;
  liquidationPrice?: number | null;
  unrealizedPnl?: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  openedAt?: string;
}

export interface NormalizedFill {
  provider: string;
  externalId: string;
  asset: string;
  symbol: string;
  type: TransactionType;
  side?: "BUY" | "SELL" | null;
  quantity: number;
  price: number;
  fee: number;
  feeAsset?: string | null;
  total: number;
  executedAt: string;
}

export interface WsClientMessage {
  type: "subscribe" | "unsubscribe" | "ping";
  channels?: string[];
}

export interface WsServerMessage {
  type:
    | "hello"
    | "ticker"
    | "portfolio"
    | "status"
    | "alert"
    | "pong"
    | "error";
  payload?: unknown;
}

export function maskApiKey(key: string): string {
  if (!key) return "";
  if (key.length <= 4) return "*".repeat(key.length);
  return `${"*".repeat(Math.max(16, key.length - 4))}${key.slice(-4)}`;
}
