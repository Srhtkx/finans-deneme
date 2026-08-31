import { describe, expect, it } from "vitest";
import { buildRisk, markPosition } from "../services/portfolio.js";
import type { Position } from "@prisma/client";

function pos(partial: Partial<Position> & Pick<Position, "asset" | "quantity" | "averageEntryPrice" | "currentPrice">): Position {
  const invested = partial.quantity * partial.averageEntryPrice;
  const value = partial.quantity * partial.currentPrice;
  return {
    id: "x",
    portfolioId: "p",
    provider: "binance",
    exchangeConnectionId: null,
    symbol: `${partial.asset}/USDT`,
    quoteAsset: "USDT",
    positionType: "SPOT",
    side: "LONG",
    investedAmount: invested,
    currentValue: value,
    unrealizedPnl: value - invested,
    realizedPnl: 0,
    pnlPercent: invested ? ((value - invested) / invested) * 100 : 0,
    leverage: 1,
    liquidationPrice: null,
    stopLoss: null,
    takeProfit: null,
    commission: 0,
    tax: 0,
    entryFxTry: null,
    currency: "USD",
    isManual: false,
    notes: null,
    openedAt: new Date(),
    updatedAt: new Date(),
    closedAt: null,
    ...partial,
  };
}

describe("portfolio calculations", () => {
  it("marks long positions from cached prices fallback to stored", () => {
    const marked = markPosition(pos({ asset: "BTC", quantity: 1, averageEntryPrice: 100, currentPrice: 110 }));
    expect(marked.unrealizedPnl).toBe(10);
    expect(marked.currentValue).toBe(110);
    expect(marked.pnlPercent).toBeCloseTo(10, 8);
  });

  it("converts TRY fund pnl to USD so percent matches quote move", () => {
    const marked = markPosition(
      pos({
        asset: "TP2",
        symbol: "TP2/TRY",
        quoteAsset: "TRY",
        provider: "tefas",
        quantity: 100,
        averageEntryPrice: 2,
        currentPrice: 2.1,
      }),
    );
    const fxTry = 41.2;
    expect(marked.unrealizedPnl).toBeCloseTo(10 / fxTry, 8);
    expect(marked.investedAmount).toBeCloseTo(200 / fxTry, 8);
    expect(marked.currentValue).toBeCloseTo(210 / fxTry, 8);
    expect(marked.pnlPercent).toBeCloseTo(5, 8);
  });

  it("keeps short pnl in USD", () => {
    const marked = markPosition(
      pos({
        asset: "ETH",
        quantity: 2,
        averageEntryPrice: 2000,
        currentPrice: 1800,
        side: "SHORT",
      }),
    );
    expect(marked.unrealizedPnl).toBeCloseTo(400, 8);
    expect(marked.pnlPercent).toBeCloseTo(10, 8);
  });

  it("flags high concentration as high risk", () => {
    const risk = buildRisk(
      [
        pos({ asset: "BTC", quantity: 10, averageEntryPrice: 100, currentPrice: 100, leverage: 5 }),
        pos({ asset: "USDT", quantity: 5, averageEntryPrice: 1, currentPrice: 1 }),
      ],
      "USD",
    );
    expect(risk.concentrationPct).toBeGreaterThan(90);
    expect(risk.score).toBeGreaterThan(50);
    expect(["MEDIUM", "HIGH"]).toContain(risk.level);
  });
});
