import { describe, expect, it } from "vitest";
import type { Position } from "@prisma/client";
import { clipPerformanceStart, enterBucket, holdingAt, investedInBase } from "./performance.js";
import { getFx } from "./fx.js";

function pos(partial: Partial<Position> & Pick<Position, "asset" | "quantity" | "averageEntryPrice" | "quoteAsset">): Position {
  return {
    id: "x",
    portfolioId: "p",
    provider: "manual",
    exchangeConnectionId: null,
    symbol: `${partial.asset}/${partial.quoteAsset}`,
    positionType: "LONG",
    side: "LONG",
    currentPrice: partial.averageEntryPrice,
    investedAmount: 0,
    currentValue: 0,
    unrealizedPnl: 0,
    realizedPnl: 0,
    pnlPercent: 0,
    leverage: 1,
    liquidationPrice: null,
    stopLoss: null,
    takeProfit: null,
    commission: 0,
    tax: 0,
    entryFxTry: null,
    currency: "TRY",
    isManual: true,
    notes: null,
    openedAt: new Date(),
    updatedAt: new Date(),
    closedAt: null,
    ...partial,
  };
}

describe("performance window", () => {
  const day = 86_400_000;
  const now = Date.parse("2026-08-31T12:00:00+03:00");

  it("starts at first openedAt when that is later than the selected range", () => {
    const rangeStart = now - 30 * day;
    const opened = now - 5 * day;
    expect(clipPerformanceStart(rangeStart, [opened, now - 2 * day])).toBe(opened);
  });

  it("keeps the range start when holdings are older", () => {
    const rangeStart = now - 30 * day;
    expect(clipPerformanceStart(rangeStart, [now - 90 * day])).toBe(rangeStart);
  });

  it("excludes a position from buckets that end before it opened", () => {
    const opened = now;
    const bucketMs = day;
    expect(holdingAt(opened, now - 2 * day, bucketMs)).toBe(false);
    expect(holdingAt(opened, now - day, bucketMs)).toBe(true);
    expect(holdingAt(opened, now, bucketMs)).toBe(true);
  });

  it("enters no earlier than the visible window", () => {
    const startBucket = now - 30 * day;
    expect(enterBucket(now - 90 * day, startBucket, day)).toBe(startBucket);
    expect(enterBucket(now - 5 * day, startBucket, day)).toBeGreaterThan(startBucket);
  });
});

describe("investedInBase", () => {
  it("locks TRY cost at quantity × entry (alım kuru ile)", () => {
    const p = pos({
      asset: "THYAO",
      quoteAsset: "TRY",
      quantity: 10,
      averageEntryPrice: 300,
      entryFxTry: 42,
    });
    expect(investedInBase(p, "TRY")).toBeCloseTo(3000, 6);
  });

  it("converts USDT cost to TRY with current FX", () => {
    const p = pos({
      asset: "BTC",
      quoteAsset: "USDT",
      quantity: 0.5,
      averageEntryPrice: 80_000,
    });
    expect(investedInBase(p, "TRY")).toBeCloseTo(40_000 * getFx().TRY, 0);
  });
});
