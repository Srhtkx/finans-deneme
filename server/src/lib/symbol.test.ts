import { describe, expect, it } from "vitest";
import { parseOkxInstId, toInternalSymbol, toProviderSymbol } from "../lib/symbol.js";

describe("symbol normalization", () => {
  it("normalizes binance concatenated pairs", () => {
    expect(toInternalSymbol("BTCUSDT")).toBe("BTC/USDT");
    expect(toInternalSymbol("ethusdt")).toBe("ETH/USDT");
    expect(toInternalSymbol("SOLTRY")).toBe("SOL/TRY");
  });

  it("normalizes okx hyphen pairs", () => {
    expect(toInternalSymbol("BTC-USDT")).toBe("BTC/USDT");
    expect(toInternalSymbol("BTC-USDT-SWAP")).toBe("BTC/USDT");
  });

  it("normalizes BIST yahoo symbols", () => {
    expect(toInternalSymbol("THYAO.IS")).toBe("THYAO/TRY");
    expect(toProviderSymbol("THYAO/TRY", "bist")).toBe("THYAO.IS");
  });

  it("converts back to provider formats", () => {
    expect(toProviderSymbol("BTC/USDT", "binance")).toBe("BTCUSDT");
    expect(toProviderSymbol("BTC/USDT", "okx")).toBe("BTC-USDT");
    expect(toProviderSymbol("YAC/TRY", "tefas")).toBe("YAC");
  });

  it("parses okx inst ids", () => {
    expect(parseOkxInstId("BTC-USDT-SWAP")).toEqual({
      symbol: "BTC/USDT",
      asset: "BTC",
      quoteAsset: "USDT",
      positionType: "PERPETUAL",
    });
    expect(parseOkxInstId("BTC-USDT")).toEqual({
      symbol: "BTC/USDT",
      asset: "BTC",
      quoteAsset: "USDT",
      positionType: "SPOT",
    });
  });
});
