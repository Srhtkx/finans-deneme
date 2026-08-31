import { config } from "../config.js";
import { BistMarketProvider } from "./bist/index.js";
import { BinanceAccountProvider, BinanceMarketProvider } from "./binance/index.js";
import { CoinGeckoMarketProvider } from "./coingecko/index.js";
import { MexcMarketProvider } from "./mexc/index.js";
import { GateMarketProvider } from "./gate/index.js";
import { MockAccountProvider, MockMarketProvider } from "./mock/index.js";
import { OkxAccountProvider, OkxMarketProvider } from "./okx/index.js";
import { TefasMarketProvider } from "./tefas/index.js";
import { registry } from "./registry.js";

export function registerProviders() {
  const binanceMarket = new BinanceMarketProvider();
  const okxMarket = new OkxMarketProvider();
  const gecko = new CoinGeckoMarketProvider();
  const mexc = new MexcMarketProvider();
  const gate = new GateMarketProvider();

  registry.registerMarket(binanceMarket);
  registry.registerMarket(okxMarket);
  registry.registerMarket(mexc);
  registry.registerMarket(gate);
  registry.registerMarket(gecko);
  registry.registerMarket(new BistMarketProvider());
  registry.registerMarket(new TefasMarketProvider());

  if (config.mockMode) {
    registry.registerAccount(new MockAccountProvider("binance"));
    registry.registerAccount(new MockAccountProvider("okx"));
    registry.registerMarket(new MockMarketProvider("mock"));
  } else {
    registry.registerAccount(new BinanceAccountProvider());
    registry.registerAccount(new OkxAccountProvider());
  }
}

export { registry };
