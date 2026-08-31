import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../prisma.js";

export async function alertRoutes(app: FastifyInstance) {
  app.get("/api/alerts", { preHandler: [app.authenticate] }, async (req) => {
    return prisma.alert.findMany({ where: { userId: req.user.sub }, orderBy: { createdAt: "desc" } });
  });

  app.post("/api/alerts", { preHandler: [app.authenticate] }, async (req) => {
    const body = z.object({
      name: z.string().min(1),
      kind: z.enum(["PRICE", "POSITION_PNL_PCT", "PORTFOLIO_VALUE"]),
      symbol: z.string().optional(),
      operator: z.enum([">", "<", "gte", "lte"]).default(">"),
      threshold: z.number(),
      channel: z.enum(["BROWSER", "EMAIL", "TELEGRAM", "DISCORD"]).default("BROWSER"),
    }).parse(req.body);
    return prisma.alert.create({
      data: { ...body, userId: req.user.sub, enabled: true },
    });
  });

  app.patch("/api/alerts/:id", { preHandler: [app.authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    const body = z.object({ enabled: z.boolean().optional(), threshold: z.number().optional() }).parse(req.body);
    return prisma.alert.update({ where: { id }, data: body });
  });

  app.delete("/api/alerts/:id", { preHandler: [app.authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    await prisma.alert.deleteMany({ where: { id, userId: req.user.sub } });
    return { ok: true };
  });
}
