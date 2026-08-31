import type { FastifyInstance } from "fastify";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { config } from "../config.js";

const loginSchema = z.object({
  email: z.string().trim().min(3).max(255),
  password: z.string().min(1),
});

export async function authRoutes(app: FastifyInstance) {
  app.post("/api/auth/login", async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "E-posta veya şifre geçersiz" });
    }
    const body = parsed.data;
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      return reply.code(401).send({ error: "Invalid credentials" });
    }
    const token = app.jwt.sign({ sub: user.id, email: user.email });
    reply.setCookie("token", token, { path: "/", httpOnly: true, sameSite: "lax" });
    return { token, user: publicUser(user) };
  });

  app.post("/api/auth/register", async (req, reply) => {
    const body = z
      .object({ email: z.string().email(), password: z.string().min(6), displayName: z.string().min(1) })
      .parse(req.body);
    const exists = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (exists) return reply.code(409).send({ error: "Email already used" });
    const user = await prisma.user.create({
      data: {
        email: body.email.toLowerCase(),
        passwordHash: await bcrypt.hash(body.password, 10),
        displayName: body.displayName,
        portfolios: { create: { name: "Ana Portföy", isDefault: true } },
      },
    });
    const token = app.jwt.sign({ sub: user.id, email: user.email });
    reply.setCookie("token", token, { path: "/", httpOnly: true, sameSite: "lax" });
    return { token, user: publicUser(user) };
  });

  app.post("/api/auth/demo", async (req, reply) => {
    if (!config.mockMode) return reply.code(403).send({ error: "Demo login disabled" });
    const user = await prisma.user.findFirst({ where: { email: "demo@local" } });
    if (!user) return reply.code(404).send({ error: "Demo user missing. Run seed." });
    const token = app.jwt.sign({ sub: user.id, email: user.email });
    reply.setCookie("token", token, { path: "/", httpOnly: true, sameSite: "lax" });
    return { token, user: publicUser(user) };
  });

  app.get("/api/auth/me", { preHandler: [app.authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
    return publicUser(user);
  });

  app.post("/api/auth/logout", async (_req, reply) => {
    reply.clearCookie("token", { path: "/" });
    return { ok: true };
  });
}

function publicUser(user: { id: string; email: string; displayName: string; baseCurrency: string; costMethod: string }) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    baseCurrency: user.baseCurrency,
    costMethod: user.costMethod,
  };
}
