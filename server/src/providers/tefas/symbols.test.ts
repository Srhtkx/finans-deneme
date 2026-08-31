import { describe, expect, it } from "vitest";
import { fundCodeOf, isTefasSymbol, toTefasSymbol } from "./symbols.js";

describe("TEFAS symbol mapping", () => {
  it("maps fund codes to TRY", () => {
    expect(fundCodeOf("YAC")).toBe("YAC");
    expect(toTefasSymbol("YAC")).toBe("YAC/TRY");
    expect(toTefasSymbol("tte/try")).toBe("TTE/TRY");
  });

  it("detects funds vs BIST and crypto", () => {
    expect(isTefasSymbol("YAC/TRY")).toBe(true);
    expect(isTefasSymbol("AU1")).toBe(true);
    expect(isTefasSymbol("THYAO/TRY")).toBe(false);
    expect(isTefasSymbol("BTC/TRY")).toBe(false);
    expect(isTefasSymbol("THY/TRY")).toBe(false);
  });
});
