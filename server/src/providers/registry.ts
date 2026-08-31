import type { IAccountProvider, IMarketDataProvider } from "./types.js";
import { logProvider } from "../logger.js";

export class ProviderRegistry {
  private market = new Map<string, IMarketDataProvider>();
  private account = new Map<string, IAccountProvider>();
  private fallbackOrder: string[] = [];

  registerMarket(provider: IMarketDataProvider) {
    this.market.set(provider.id, provider);
    if (!this.fallbackOrder.includes(provider.id)) this.fallbackOrder.push(provider.id);
    logProvider("Registry", `market provider registered: ${provider.id}`);
  }

  registerAccount(provider: IAccountProvider) {
    this.account.set(provider.id, provider);
    logProvider("Registry", `account provider registered: ${provider.id}`);
  }

  getMarket(id: string): IMarketDataProvider | undefined {
    return this.market.get(id);
  }

  getAccount(id: string): IAccountProvider | undefined {
    return this.account.get(id);
  }

  listMarket(): IMarketDataProvider[] {
    return [...this.market.values()];
  }

  listAccount(): IAccountProvider[] {
    return [...this.account.values()];
  }

  fallbackChain(preferred?: string): IMarketDataProvider[] {
    const ids = preferred
      ? [preferred, ...this.fallbackOrder.filter((id) => id !== preferred)]
      : this.fallbackOrder;
    return ids.map((id) => this.market.get(id)).filter(Boolean) as IMarketDataProvider[];
  }
}

export const registry = new ProviderRegistry();
