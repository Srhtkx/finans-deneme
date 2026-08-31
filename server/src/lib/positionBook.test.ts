import { describe, expect, it } from "vitest";
import { resolvePositionBook } from "./positionBook.js";

describe("resolvePositionBook", () => {
  it("keeps custom books instead of collapsing onto bist/tefas", () => {
    expect(resolvePositionBook("MİDAS KRİPTO", "ETH/USDT").provider).toBe("MİDAS KRİPTO");
    expect(resolvePositionBook("OKX", "ETH/USDT").provider).toBe("OKX");
    expect(resolvePositionBook("MİDAS KRİPTO", "THYAO/TRY").provider).toBe("MİDAS KRİPTO");
    expect(resolvePositionBook("MİDAS KRİPTO", "YAC/TRY").provider).toBe("MİDAS KRİPTO");
  });

  it("still routes market data for known assets", () => {
    expect(resolvePositionBook("MİDAS KRİPTO", "YAC/TRY").market).toBe("tefas");
    expect(resolvePositionBook("MİDAS KRİPTO", "THYAO/TRY").market).toBe("bist");
    expect(resolvePositionBook("okx", "ETH/USDT")).toEqual({ provider: "okx", market: undefined });
    expect(resolvePositionBook("OKX", "ETH/USDT").provider).toBe("OKX");
  });

  it("canonical sources stay canonical", () => {
    expect(resolvePositionBook("tefas", "YAC/TRY")).toEqual({ provider: "tefas", market: "tefas" });
    expect(resolvePositionBook("BIST", "THYAO/TRY")).toEqual({ provider: "bist", market: "bist" });
    expect(resolvePositionBook("manual", "BTC/USDT").provider).toBe("manual");
  });
});
