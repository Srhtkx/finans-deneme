import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { POSITION_TYPES } from "@portfolio/shared";
import { prisma } from "../prisma.js";
import { resolvePositionBook } from "../lib/positionBook.js";
import { getKlinesWithFallback, getTickerWithFallback } from "../services/marketData.js";
import { priceCache } from "../services/priceCache.js";
import { markPosition } from "../services/portfolio.js";
import { serializePosition } from "./portfolio.js";
import { syncUser } from "../services/sync.js";
import { recordManualTrade } from "../services/trades.js";
import { closePosition } from "../services/closePosition.js";
import { getFx, usdToBase } from "../services/fx.js";

export async function positionRoutes(app: FastifyInstance) {
  app.get("/api/positions/closed", { preHandler: [app.authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
    const rows = await prisma.position.findMany({
      where: { portfolio: { userId: req.user.sub }, closedAt: { not: null } },
      orderBy: { closedAt: "desc" },
      take: 200,
    });
    const serialized = rows.map((p) => {
      const base = serializePosition(p, user.baseCurrency);
      return {
        ...base,
        closedAt: p.closedAt,
        exitPrice: p.currentPrice,
        pnlBase: usdToBase(p.realizedPnl, user.baseCurrency),
        realizedBase: usdToBase(p.realizedPnl, user.baseCurrency),
        commissionBase: usdToBase(p.commission || 0, user.baseCurrency),
        taxBase: usdToBase(p.tax || 0, user.baseCurrency),
        investedBase: usdToBase(p.investedAmount, user.baseCurrency),
        valueBase: usdToBase(p.currentValue, user.baseCurrency),
        pnlPercent: p.pnlPercent,
      };
    });
    const realizedTotal = serialized.reduce((s, p) => s + p.realizedBase, 0);
    const taxTotal = serialized.reduce((s, p) => s + p.taxBase, 0);
    const commissionTotal = serialized.reduce((s, p) => s + p.commissionBase, 0);
    return {
      positions: serialized,
      count: serialized.length,
      realizedTotal,
      taxTotal,
      commissionTotal,
      currency: user.baseCurrency,
    };
  });

  app.delete("/api/positions/closed", { preHandler: [app.authenticate] }, async (req) => {
    const result = await prisma.position.deleteMany({
      where: { portfolio: { userId: req.user.sub }, closedAt: { not: null } },
    });
    return { ok: true, deleted: result.count };
  });

  app.get("/api/positions/:id", { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
    const pos = await prisma.position.findFirst({
      where: { id, portfolio: { userId: req.user.sub }, closedAt: null },
    });
    if (!pos) return reply.code(404).send({ error: "Not found" });
    const marked = markPosition(pos);
    return serializePosition(marked, user.baseCurrency);
  });

  app.get("/api/positions/:id/candles", { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = req.query as { interval?: string };
    const pos = await prisma.position.findFirst({
      where: { id, portfolio: { userId: req.user.sub } },
    });
    if (!pos) return reply.code(404).send({ error: "Not found" });
    const candles = await getKlinesWithFallback(pos.symbol, q.interval ?? "1h", 400, resolvePositionBook(pos.provider, pos.symbol).market ?? pos.provider);
    return { candles, symbol: pos.symbol };
  });

  app.post("/api/positions/manual", { preHandler: [app.authenticate] }, async (req) => {
    const body = z.object({
      asset: z.string().min(1),
      quoteAsset: z.string().default("USD"),
      quantity: z.number().positive(),
      averageEntryPrice: z.number().positive(),
      source: z.string().default("manual"),
      positionType: z.enum(POSITION_TYPES).default("MANUAL"),
      side: z.enum(["LONG", "SHORT"]).default("LONG"),
      stopLoss: z.number().optional(),
      takeProfit: z.number().optional(),
      /** Elle girilen alım USDTRY; boşsa anlık kur */
      entryFxTry: z.number().positive().optional(),
    }).parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user.sub },
      include: { portfolios: true },
    });
    const portfolio = user.portfolios.find((p) => p.isDefault) ?? user.portfolios[0];
    const asset = body.asset.toUpperCase().replace(/\.IS$/, "");
    const quoteAsset = body.quoteAsset.toUpperCase();
    const symbol = `${asset}/${quoteAsset}`;
    const { provider, market } = resolvePositionBook(body.source, symbol);
    let current = body.averageEntryPrice;
    const cached = priceCache.get(symbol, market) ?? priceCache.get(symbol);
    if (cached?.last) {
      current = cached.last;
    } else {
      try {
        const t = await Promise.race([
          getTickerWithFallback(symbol, market),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("ticker timeout")), 1500)),
        ]);
        current = t.last;
      } catch {
        /* keep entry — poller fills NAV later */
      }
    }
    void getTickerWithFallback(symbol, market).catch(() => undefined);
    const liveFx = getFx().TRY || 1;
    const manualFx = body.entryFxTry && body.entryFxTry > 0 ? body.entryFxTry : null;
    let entryFxTry = manualFx ?? liveFx;
    const existing = await prisma.position.findFirst({
      where: {
        portfolioId: portfolio.id,
        provider,
        symbol,
        positionType: body.positionType,
        side: body.side,
        isManual: true,
        closedAt: null,
      },
    });
    // Ek alımda (elle kur yoksa) eski maliyet USD'sini koruyacak şekilde kur ortalaması
    if (!manualFx && existing && existing.quantity > 0 && body.quantity > existing.quantity) {
      const addQty = body.quantity - existing.quantity;
      const oldFx = existing.entryFxTry && existing.entryFxTry > 0 ? existing.entryFxTry : liveFx;
      const oldTry = existing.quantity * existing.averageEntryPrice;
      const addTry = addQty * body.averageEntryPrice;
      if (quoteAsset === "TRY" && oldTry + addTry > 0) {
        const oldUsd = oldTry / oldFx;
        const addUsd = addTry / liveFx;
        entryFxTry = (oldTry + addTry) / (oldUsd + addUsd);
      } else {
        entryFxTry = oldFx;
      }
    } else if (!manualFx && existing?.entryFxTry && existing.entryFxTry > 0 && body.quantity <= existing.quantity) {
      entryFxTry = existing.entryFxTry;
    }

    const payload = {
      portfolioId: portfolio.id,
      provider,
      symbol,
      asset,
      quoteAsset,
      positionType: body.positionType,
      side: body.side,
      quantity: body.quantity,
      averageEntryPrice: body.averageEntryPrice,
      currentPrice: current,
      investedAmount: body.quantity * body.averageEntryPrice,
      currentValue: body.quantity * current,
      stopLoss: body.stopLoss,
      takeProfit: body.takeProfit,
      entryFxTry,
      isManual: true,
      closedAt: null,
    };
    const pos = existing
      ? await prisma.position.update({ where: { id: existing.id }, data: payload })
      : await prisma.position.create({ data: payload });
    const prevQty = existing?.quantity ?? 0;
    const delta = body.quantity - prevQty;
    if (!existing) {
      await recordManualTrade({
        userId: user.id,
        portfolioId: portfolio.id,
        provider,
        asset,
        symbol,
        type: body.side === "SHORT" ? "SELL" : "BUY",
        quantity: body.quantity,
        price: body.averageEntryPrice,
      });
    } else if (Math.abs(delta) > 1e-12) {
      await recordManualTrade({
        userId: user.id,
        portfolioId: portfolio.id,
        provider,
        asset,
        symbol,
        type: delta > 0 ? "BUY" : "SELL",
        quantity: Math.abs(delta),
        price: body.averageEntryPrice,
      });
    }
    return serializePosition(markPosition(pos), user.baseCurrency);
  });

  app.post("/api/positions/:id/close", { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({
      exitPrice: z.number().positive(),
      quantity: z.number().positive().optional(),
      commission: z.number().min(0).optional(),
      tax: z.number().min(0).optional(),
    }).parse(req.body);
    try {
      const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
      const result = await closePosition({
        userId: req.user.sub,
        positionId: id,
        exitPrice: body.exitPrice,
        quantity: body.quantity,
        commissionBase: body.commission,
        taxBase: body.tax,
        baseCurrency: user.baseCurrency,
      });
      return {
        ok: true,
        realizedUsd: result.realizedUsd,
        realizedBase: usdToBase(result.realizedUsd, user.baseCurrency),
        commissionBase: usdToBase(result.commissionUsd, user.baseCurrency),
        taxBase: usdToBase(result.taxUsd, user.baseCurrency),
        closed: serializePosition(result.closed, user.baseCurrency),
        remaining: result.remaining ? serializePosition(markPosition(result.remaining), user.baseCurrency) : null,
      };
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode ?? 500;
      return reply.code(status).send({ error: (e as Error).message });
    }
  });

  app.patch("/api/positions/:id", { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({
      stopLoss: z.number().nullable().optional(),
      takeProfit: z.number().nullable().optional(),
      quantity: z.number().positive().optional(),
      averageEntryPrice: z.number().positive().optional(),
      entryFxTry: z.number().positive().optional(),
      notes: z.string().nullable().optional(),
    }).parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
    const pos = await prisma.position.findFirst({ where: { id, portfolio: { userId: req.user.sub } } });
    if (!pos) return reply.code(404).send({ error: "Not found" });
    if (pos.closedAt) return reply.code(400).send({ error: "Kapalı pozisyon düzenlenemez" });

    const quantity = body.quantity ?? pos.quantity;
    const averageEntryPrice = body.averageEntryPrice ?? pos.averageEntryPrice;
    const data: {
      stopLoss?: number | null;
      takeProfit?: number | null;
      quantity?: number;
      averageEntryPrice?: number;
      entryFxTry?: number;
      notes?: string | null;
      investedAmount?: number;
      currentValue?: number;
    } = {};
    if (body.stopLoss !== undefined) data.stopLoss = body.stopLoss;
    if (body.takeProfit !== undefined) data.takeProfit = body.takeProfit;
    if (body.entryFxTry !== undefined) data.entryFxTry = body.entryFxTry;
    if (body.notes !== undefined) data.notes = body.notes;
    if (body.quantity !== undefined) data.quantity = body.quantity;
    if (body.averageEntryPrice !== undefined) data.averageEntryPrice = body.averageEntryPrice;
    if (body.quantity !== undefined || body.averageEntryPrice !== undefined) {
      data.investedAmount = quantity * averageEntryPrice;
      data.currentValue = quantity * (pos.currentPrice || averageEntryPrice);
    }

    const updated = await prisma.position.update({ where: { id }, data });
    return serializePosition(markPosition(updated), user.baseCurrency);
  });

  app.delete("/api/positions/:id", { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const pos = await prisma.position.findFirst({ where: { id, portfolio: { userId: req.user.sub } } });
    if (!pos) return reply.code(404).send({ error: "Pozisyon bulunamadı" });

    // Kapanmış kayıt: geçmişten kalıcı sil (deneme / yanlış satış)
    if (pos.closedAt) {
      await prisma.position.delete({ where: { id } });
      return { ok: true, deleted: true };
    }

    if (pos.quantity > 0) {
      await recordManualTrade({
        userId: req.user.sub,
        portfolioId: pos.portfolioId,
        provider: pos.provider,
        asset: pos.asset,
        symbol: pos.symbol,
        type: pos.side === "SHORT" ? "BUY" : "SELL",
        quantity: pos.quantity,
        price: pos.currentPrice || pos.averageEntryPrice,
      });
    }
    await prisma.position.update({
      where: { id },
      data: { closedAt: new Date(), quantity: 0, currentValue: 0, investedAmount: 0, unrealizedPnl: 0 },
    });
    return { ok: true };
  });

  app.post("/api/positions/sync", { preHandler: [app.authenticate] }, async (req) => {
    await syncUser(req.user.sub);
    return { ok: true };
  });
}
