import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { BASE_CURRENCIES, COST_METHODS } from "@portfolio/shared";
import { prisma } from "../prisma.js";

export async function settingsRoutes(app: FastifyInstance) {
  app.patch("/api/settings", { preHandler: [app.authenticate] }, async (req) => {
    const body = z.object({
      displayName: z.string().min(1).optional(),
      baseCurrency: z.enum(BASE_CURRENCIES).optional(),
      costMethod: z.enum(COST_METHODS).optional(),
    }).parse(req.body);
    const user = await prisma.user.update({ where: { id: req.user.sub }, data: body });
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      baseCurrency: user.baseCurrency,
      costMethod: user.costMethod,
    };
  });
}

export async function healthRoutes(app: FastifyInstance) {
  app.get("/api/health", async () => {
    const statuses = await prisma.providerStatus.findMany();
    return { ok: true, mockMode: (await import("../config.js")).config.mockMode, providers: statuses };
  });
}
