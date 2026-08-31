import Decimal from "decimal.js";
import type { CostMethod, NormalizedFill } from "@portfolio/shared";

export interface Lot {
  qty: Decimal;
  price: Decimal;
  fee: Decimal;
}

export interface CostResult {
  remainingQty: number;
  averageEntry: number;
  realizedPnl: number;
  totalFees: number;
  investedCapital: number;
  remainingLots: Lot[];
}

function toDec(n: number) {
  return new Decimal(n || 0);
}

export function applyFills(fills: NormalizedFill[], method: CostMethod): CostResult {
  const sorted = [...fills].sort(
    (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime(),
  );
  const lots: Lot[] = [];
  let realized = new Decimal(0);
  let fees = new Decimal(0);

  for (const f of sorted) {
    fees = fees.add(toDec(f.fee));
    if (f.type === "DEPOSIT" || f.type === "FEE" || f.type === "FUNDING") continue;
    if (f.type === "WITHDRAWAL") continue;

    const qty = toDec(f.quantity);
    const price = toDec(f.price);
    const isBuy = f.type === "BUY" || f.side === "BUY";
    const isSell = f.type === "SELL" || f.side === "SELL";

    if (isBuy && !isSell) {
      lots.push({ qty, price, fee: toDec(f.fee) });
      continue;
    }

    if (isSell) {
      let remaining = qty;
      while (remaining.gt(0) && lots.length) {
        const idx = method === "LIFO" ? lots.length - 1 : 0;
        const lot = lots[idx];
        const take = Decimal.min(lot.qty, remaining);
        realized = realized.add(take.mul(price.sub(lot.price)));
        lot.qty = lot.qty.sub(take);
        remaining = remaining.sub(take);
        if (lot.qty.lte(0)) lots.splice(idx, 1);
      }
    }
  }

  const remainingQty = lots.reduce((s, l) => s.add(l.qty), new Decimal(0));
  const invested = lots.reduce((s, l) => s.add(l.qty.mul(l.price)), new Decimal(0));
  const averageEntry = remainingQty.gt(0) ? invested.div(remainingQty) : new Decimal(0);

  return {
    remainingQty: remainingQty.toNumber(),
    averageEntry: averageEntry.toNumber(),
    realizedPnl: realized.toNumber(),
    totalFees: fees.toNumber(),
    investedCapital: invested.toNumber(),
    remainingLots: lots,
  };
}

export function unrealizedPnl(params: {
  quantity: number;
  averageEntry: number;
  currentPrice: number;
  side: "LONG" | "SHORT";
}): number {
  const qty = toDec(params.quantity);
  const entry = toDec(params.averageEntry);
  const px = toDec(params.currentPrice);
  if (params.side === "SHORT") return entry.sub(px).mul(qty).toNumber();
  return px.sub(entry).mul(qty).toNumber();
}

export function pnlPercent(unrealized: number, invested: number): number {
  if (!invested) return 0;
  return toDec(unrealized).div(invested).mul(100).toNumber();
}
