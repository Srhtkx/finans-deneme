import type { Position } from "@prisma/client";
import { prisma } from "../prisma.js";
import { baseToUsd, quoteToUsd, positionValueUsd } from "./fx.js";
import { pnlPercent, unrealizedPnl } from "./pnl.js";
import { recordManualTrade } from "./trades.js";
import { priceCache } from "./priceCache.js";

export function realizedClosePnlUsd(params: {
  quantity: number;
  averageEntry: number;
  exitPrice: number;
  side: string;
  quoteAsset: string;
}) {
  const quotePnl = unrealizedPnl({
    quantity: params.quantity,
    averageEntry: params.averageEntry,
    currentPrice: params.exitPrice,
    side: params.side === "SHORT" ? "SHORT" : "LONG",
  });
  return quoteToUsd(quotePnl, params.quoteAsset);
}

export async function closePosition(opts: {
  userId: string;
  positionId: string;
  exitPrice: number;
  quantity?: number;
  /** Costs in user's base currency (TRY etc.) */
  commissionBase?: number;
  taxBase?: number;
  baseCurrency: string;
}) {
  const pos = await prisma.position.findFirst({
    where: { id: opts.positionId, portfolio: { userId: opts.userId }, closedAt: null },
  });
  if (!pos) throw Object.assign(new Error("Pozisyon bulunamadı"), { statusCode: 404 });
  if (!(opts.exitPrice > 0)) throw Object.assign(new Error("Satış fiyatı geçersiz"), { statusCode: 400 });

  const sellQty = opts.quantity != null ? opts.quantity : pos.quantity;
  if (!(sellQty > 0) || sellQty > pos.quantity + 1e-12) {
    throw Object.assign(new Error("Satılacak miktar geçersiz"), { statusCode: 400 });
  }

  const commissionBase = Math.max(0, opts.commissionBase ?? 0);
  const taxBase = Math.max(0, opts.taxBase ?? 0);
  const commissionUsd = baseToUsd(commissionBase, opts.baseCurrency);
  const taxUsd = baseToUsd(taxBase, opts.baseCurrency);

  const full = Math.abs(sellQty - pos.quantity) < 1e-10;
  const grossUsd = realizedClosePnlUsd({
    quantity: sellQty,
    averageEntry: pos.averageEntryPrice,
    exitPrice: opts.exitPrice,
    side: pos.side,
    quoteAsset: pos.quoteAsset,
  });
  const realizedUsd = grossUsd - commissionUsd - taxUsd;
  const investedUsd = positionValueUsd(sellQty, pos.averageEntryPrice, pos.quoteAsset);
  const valueUsd = positionValueUsd(sellQty, opts.exitPrice, pos.quoteAsset);
  const now = new Date();

  await recordManualTrade({
    userId: opts.userId,
    portfolioId: pos.portfolioId,
    provider: pos.provider,
    asset: pos.asset,
    symbol: pos.symbol,
    type: pos.side === "SHORT" ? "BUY" : "SELL",
    quantity: sellQty,
    price: opts.exitPrice,
    fee: commissionBase + taxBase,
    feeAsset: opts.baseCurrency,
    executedAt: now,
    raw: JSON.stringify({ commission: commissionBase, tax: taxBase, currency: opts.baseCurrency }),
  });

  if (full) {
    const closed = await prisma.position.update({
      where: { id: pos.id },
      data: {
        closedAt: now,
        currentPrice: opts.exitPrice,
        quantity: sellQty,
        investedAmount: investedUsd,
        currentValue: valueUsd,
        unrealizedPnl: 0,
        realizedPnl: (pos.realizedPnl || 0) + realizedUsd,
        commission: (pos.commission || 0) + commissionUsd,
        tax: (pos.tax || 0) + taxUsd,
        pnlPercent: pnlPercent(realizedUsd, investedUsd),
        notes: pos.notes ?? "closed",
      },
    });
    return { closed, remaining: null as Position | null, realizedUsd, commissionUsd, taxUsd, grossUsd };
  }

  const remainQty = pos.quantity - sellQty;
  const remainInvested = positionValueUsd(remainQty, pos.averageEntryPrice, pos.quoteAsset);
  const ticker = priceCache.get(pos.symbol, pos.provider) ?? priceCache.get(pos.symbol);
  const live = ticker?.last || pos.currentPrice || opts.exitPrice;

  const [remaining, closed] = await prisma.$transaction([
    prisma.position.update({
      where: { id: pos.id },
      data: {
        quantity: remainQty,
        investedAmount: remainInvested,
        currentPrice: live,
        currentValue: positionValueUsd(remainQty, live, pos.quoteAsset),
      },
    }),
    prisma.position.create({
      data: {
        portfolioId: pos.portfolioId,
        provider: pos.provider,
        exchangeConnectionId: pos.exchangeConnectionId,
        symbol: pos.symbol,
        asset: pos.asset,
        quoteAsset: pos.quoteAsset,
        positionType: pos.positionType,
        side: pos.side,
        quantity: sellQty,
        averageEntryPrice: pos.averageEntryPrice,
        currentPrice: opts.exitPrice,
        investedAmount: investedUsd,
        currentValue: valueUsd,
        unrealizedPnl: 0,
        realizedPnl: realizedUsd,
        commission: commissionUsd,
        tax: taxUsd,
        pnlPercent: pnlPercent(realizedUsd, investedUsd),
        leverage: pos.leverage,
        isManual: pos.isManual,
        entryFxTry: pos.entryFxTry,
        notes: "partial-close",
        openedAt: pos.openedAt,
        closedAt: now,
      },
    }),
  ]);

  return { closed, remaining, realizedUsd, commissionUsd, taxUsd, grossUsd };
}
