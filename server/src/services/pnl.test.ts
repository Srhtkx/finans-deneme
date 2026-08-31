import { describe, expect, it } from "vitest";
import { applyFills, pnlPercent, unrealizedPnl } from "../services/pnl.js";
import type { NormalizedFill } from "@portfolio/shared";

function fill(partial: Partial<NormalizedFill> & Pick<NormalizedFill, "type" | "quantity" | "price" | "executedAt">): NormalizedFill {
  return {
    provider: "binance",
    externalId: partial.externalId ?? Math.random().toString(36),
    asset: "BTC",
    symbol: "BTC/USDT",
    side: partial.type === "BUY" ? "BUY" : partial.type === "SELL" ? "SELL" : null,
    fee: 0,
    total: partial.quantity * partial.price,
    ...partial,
  };
}

describe("PnL engine", () => {
  it("computes FIFO average cost and realized pnl", () => {
    const result = applyFills(
      [
        fill({ type: "BUY", quantity: 1, price: 100, executedAt: "2024-01-01" }),
        fill({ type: "BUY", quantity: 1, price: 200, executedAt: "2024-01-02" }),
        fill({ type: "SELL", quantity: 1, price: 250, executedAt: "2024-01-03" }),
      ],
      "FIFO",
    );
    expect(result.remainingQty).toBe(1);
    expect(result.averageEntry).toBe(200);
    expect(result.realizedPnl).toBe(150);
    expect(result.investedCapital).toBe(200);
  });

  it("computes LIFO differently from FIFO", () => {
    const fills = [
      fill({ type: "BUY", quantity: 1, price: 100, executedAt: "2024-01-01" }),
      fill({ type: "BUY", quantity: 1, price: 200, executedAt: "2024-01-02" }),
      fill({ type: "SELL", quantity: 1, price: 250, executedAt: "2024-01-03" }),
    ];
    const fifo = applyFills(fills, "FIFO");
    const lifo = applyFills(fills, "LIFO");
    expect(fifo.realizedPnl).toBe(150);
    expect(lifo.realizedPnl).toBe(50);
    expect(lifo.averageEntry).toBe(100);
  });

  it("handles partial lot consumption", () => {
    const result = applyFills(
      [
        fill({ type: "BUY", quantity: 2, price: 10, executedAt: "2024-01-01" }),
        fill({ type: "SELL", quantity: 0.5, price: 14, executedAt: "2024-01-02" }),
      ],
      "FIFO",
    );
    expect(result.remainingQty).toBe(1.5);
    expect(result.averageEntry).toBe(10);
    expect(result.realizedPnl).toBe(2);
  });

  it("computes long and short unrealized pnl", () => {
    expect(unrealizedPnl({ quantity: 0.84, averageEntry: 102_400, currentPrice: 112_850, side: "LONG" })).toBeCloseTo(8778, 0);
    expect(unrealizedPnl({ quantity: 1.1, averageEntry: 3680, currentPrice: 3520, side: "SHORT" })).toBeCloseTo(176, 5);
  });

  it("computes pnl percent", () => {
    expect(pnlPercent(8778, 0.84 * 102_400)).toBeCloseTo(10.21, 1);
    expect(pnlPercent(10, 0)).toBe(0);
  });

  it("sums fees across fills", () => {
    const result = applyFills(
      [
        fill({ type: "BUY", quantity: 1, price: 100, fee: 1, executedAt: "2024-01-01" }),
        fill({ type: "SELL", quantity: 1, price: 110, fee: 1.1, executedAt: "2024-01-02" }),
      ],
      "FIFO",
    );
    expect(result.totalFees).toBeCloseTo(2.1, 8);
  });
});
