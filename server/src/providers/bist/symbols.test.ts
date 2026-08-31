import { describe, expect, it } from "vitest";
import { BIST_STOCKS, isBistSymbol, normalizeBistSymbol, toYahooBistSymbol } from "./symbols.js";

describe("BIST symbol mapping", () => {
  it("maps yahoo and internal formats", () => {
    expect(toYahooBistSymbol("THYAO/TRY")).toBe("THYAO.IS");
    expect(toYahooBistSymbol("GARAN")).toBe("GARAN.IS");
    expect(normalizeBistSymbol("THYAO.IS")).toBe("THYAO/TRY");
  });

  it("detects BIST vs crypto TRY pairs", () => {
    expect(isBistSymbol("THYAO/TRY")).toBe(true);
    expect(isBistSymbol("THYAO.IS")).toBe(true);
    expect(isBistSymbol("BTC/TRY")).toBe(false);
    expect(isBistSymbol("BTC/USDT")).toBe(false);
    expect(isBistSymbol("YAC/TRY")).toBe(false);
  });

  it("lists named BIST stocks", () => {
    expect(BIST_STOCKS.some((s) => s.ticker === "THYAO")).toBe(true);
  });
});
