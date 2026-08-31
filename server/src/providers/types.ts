import type {
  Candle,
  NormalizedBalance,
  NormalizedFill,
  NormalizedPosition,
  Ticker,
} from "@portfolio/shared";

export interface ProviderCredentials {
  apiKey: string;
  apiSecret: string;
  passphrase?: string;
}

export interface IMarketDataProvider {
  readonly id: string;
  readonly supportsWebsocket: boolean;
  getTicker(symbol: string): Promise<Ticker>;
  getKlines(symbol: string, interval: string, limit?: number): Promise<Candle[]>;
  connectMarketStream?(
    symbols: string[],
    onTicker: (ticker: Ticker) => void,
  ): () => void;
}

export interface IAccountProvider {
  readonly id: string;
  testConnection(creds: ProviderCredentials): Promise<{ ok: boolean; message: string }>;
  getBalances(creds: ProviderCredentials): Promise<NormalizedBalance[]>;
  getPositions(creds: ProviderCredentials): Promise<NormalizedPosition[]>;
  getTransactions(
    creds: ProviderCredentials,
    since?: Date,
  ): Promise<NormalizedFill[]>;
}

/**
 * Execution is intentionally unimplemented in v1 (READ ONLY).
 * The interface exists so trading can be added later without redesigning providers.
 */
export interface IExecutionProvider {
  readonly id: string;
  readonly enabled: false;
}

export type Interval =
  | "1m"
  | "5m"
  | "15m"
  | "1h"
  | "4h"
  | "1d"
  | "1w";
