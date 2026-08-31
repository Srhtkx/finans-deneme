import type { CostMethod } from "@portfolio/shared";
import { decryptSecret } from "../crypto/secrets.js";
import { logger, logProvider } from "../logger.js";
import { prisma } from "../prisma.js";
import { registry } from "../providers/index.js";
import type { ProviderCredentials } from "../providers/types.js";
import { applyFills } from "./pnl.js";
import { BIST_WATCHLIST, isBistSymbol } from "../providers/bist/symbols.js";
import { TEFAS_WATCHLIST, isTefasSymbol } from "../providers/tefas/symbols.js";
import { getTickerWithFallback, startMarketStreams, upsertProviderStatus } from "./marketData.js";
import { markPosition } from "./portfolio.js";
import { invalidateDailyCache } from "./dailyReturns.js";
import { clientGateway } from "../ws/gateway.js";

function credsOf(row: {
  apiKeyEncrypted: string | null;
  apiSecretEncrypted: string | null;
  passphraseEncrypted: string | null;
}): ProviderCredentials {
  return {
    apiKey: row.apiKeyEncrypted ? decryptSecret(row.apiKeyEncrypted) : "",
    apiSecret: row.apiSecretEncrypted ? decryptSecret(row.apiSecretEncrypted) : "",
    passphrase: row.passphraseEncrypted ? decryptSecret(row.passphraseEncrypted) : "",
  };
}

export async function syncUser(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { connections: true, portfolios: true },
  });
  const portfolio = user.portfolios.find((p) => p.isDefault) ?? user.portfolios[0];
  if (!portfolio) throw new Error("No portfolio");

  const symbols = new Set<string>(["BTC/USDT", "ETH/USDT", "SOL/USDT", ...BIST_WATCHLIST, ...TEFAS_WATCHLIST]);

  const closed = await prisma.position.findMany({
    where: { portfolioId: portfolio.id, closedAt: { not: null } },
  });
  const hiddenKeys = new Set(closed.map((h) => `${h.provider}|${h.symbol}|${h.positionType}|${h.side}`));

  for (const conn of user.connections) {
    const account = registry.getAccount(conn.provider);
    if (!account) continue;
    const creds = credsOf(conn);
    try {
      const [balances, positions, fills] = await Promise.all([
        account.getBalances(creds),
        account.getPositions(creds),
        account.getTransactions(creds),
      ]);

      for (const fill of fills) {
        await prisma.transaction.upsert({
          where: { provider_externalId: { provider: fill.provider, externalId: fill.externalId } },
          create: {
            userId,
            portfolioId: portfolio.id,
            exchangeConnectionId: conn.id,
            provider: fill.provider,
            externalId: fill.externalId,
            asset: fill.asset,
            symbol: fill.symbol,
            type: fill.type,
            side: fill.side,
            quantity: fill.quantity,
            price: fill.price,
            fee: fill.fee,
            feeAsset: fill.feeAsset,
            total: fill.total,
            executedAt: new Date(fill.executedAt),
          },
          update: {
            quantity: fill.quantity,
            price: fill.price,
            fee: fill.fee,
            total: fill.total,
          },
        });
      }

      await prisma.position.deleteMany({
        where: { portfolioId: portfolio.id, exchangeConnectionId: conn.id, isManual: false, closedAt: null },
      });

      const assetFills = new Map<string, typeof fills>();
      for (const f of fills) {
        const list = assetFills.get(f.asset) ?? [];
        list.push(f);
        assetFills.set(f.asset, list);
      }

      for (const pos of positions) {
        const key = `${pos.provider}|${pos.symbol}|${pos.positionType}|${pos.side}`;
        if (hiddenKeys.has(key)) continue;
        symbols.add(pos.symbol);
        const cost = applyFills(assetFills.get(pos.asset) ?? [], user.costMethod as CostMethod);
        const avg = pos.averageEntryPrice || cost.averageEntry;
        await prisma.position.create({
          data: {
            portfolioId: portfolio.id,
            provider: pos.provider,
            exchangeConnectionId: conn.id,
            symbol: pos.symbol,
            asset: pos.asset,
            quoteAsset: pos.quoteAsset,
            positionType: pos.positionType,
            side: pos.side,
            quantity: pos.quantity,
            averageEntryPrice: avg,
            currentPrice: pos.currentPrice,
            investedAmount: avg * pos.quantity,
            leverage: pos.leverage,
            liquidationPrice: pos.liquidationPrice,
            stopLoss: pos.stopLoss,
            takeProfit: pos.takeProfit,
            realizedPnl: cost.realizedPnl,
            openedAt: pos.openedAt ? new Date(pos.openedAt) : new Date(),
          },
        });
      }

      for (const b of balances) {
        if (b.asset === "USDT" || b.asset === "USDC" || b.asset === "FDUSD") {
          const symbol = `${b.asset}/USDT`;
          const key = `${conn.provider}|${symbol}|SPOT|LONG`;
          if (hiddenKeys.has(key)) continue;
          symbols.add(symbol);
          await prisma.position.create({
            data: {
              portfolioId: portfolio.id,
              provider: conn.provider,
              exchangeConnectionId: conn.id,
              symbol: `${b.asset}/USDT`,
              asset: b.asset,
              quoteAsset: "USDT",
              positionType: "SPOT",
              side: "LONG",
              quantity: b.total,
              averageEntryPrice: 1,
              currentPrice: 1,
              investedAmount: b.total,
              currentValue: b.total,
            },
          });
        }
      }

      await prisma.exchangeConnection.update({
        where: { id: conn.id },
        data: { status: "connected", lastSyncAt: new Date(), lastSuccessAt: new Date(), lastError: null },
      });
      await upsertProviderStatus(conn.provider, "ok", `synced ${positions.length} positions`);
      logProvider(conn.provider === "binance" ? "BinanceProvider" : "OKXProvider", `positions synced: ${positions.length}`);
    } catch (err) {
      const message = (err as Error).message;
      await prisma.exchangeConnection.update({
        where: { id: conn.id },
        data: { status: "error", lastError: message },
      });
      await upsertProviderStatus(conn.provider, "error", message);
      logger.warn({ provider: conn.provider, err: message }, "sync failed");
    }
  }

  const manuals = await prisma.position.findMany({ where: { portfolioId: portfolio.id, isManual: true } });
  for (const m of manuals) symbols.add(m.symbol);

  startMarketStreams([...symbols]);

  await Promise.allSettled(
    [...symbols].filter((s) => !isBistSymbol(s) && !isTefasSymbol(s)).map((symbol) => getTickerWithFallback(symbol)),
  );

  const all = await prisma.position.findMany({ where: { portfolioId: portfolio.id, closedAt: null } });
  for (const p of all) {
    const marked = markPosition(p);
    await prisma.position.update({
      where: { id: p.id },
      data: {
        currentPrice: marked.currentPrice,
        investedAmount: marked.investedAmount,
        currentValue: marked.currentValue,
        unrealizedPnl: marked.unrealizedPnl,
        pnlPercent: marked.pnlPercent,
      },
    });
  }

  logProvider("Portfolio", "recalculated");
  invalidateDailyCache(userId);
  clientGateway.broadcast("portfolio", { userId });
}

export async function snapshotUser(userId: string) {
  const { buildSummary } = await import("./portfolio.js");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { portfolios: { include: { positions: true } } },
  });
  const portfolio = user.portfolios[0];
  if (!portfolio) return;
  const summary = await buildSummary(userId, portfolio.positions.filter((p) => !p.closedAt));
  await prisma.portfolioSnapshot.create({
    data: {
      userId,
      portfolioId: portfolio.id,
      totalValue: summary.totalValue,
      invested: summary.invested,
      unrealizedPnl: summary.unrealizedPnl,
      realizedPnl: summary.realizedPnl,
      cash: summary.cash,
      currency: summary.currency,
      breakdown: JSON.stringify({ openPositions: summary.openPositions }),
      timestamp: new Date(),
    },
  });
}
