import { prisma } from "../prisma.js";
import { logger } from "../logger.js";
import { markPosition, buildSummary } from "./portfolio.js";
import { priceCache } from "./priceCache.js";
import { usdToBase } from "./fx.js";
import { clientGateway } from "../ws/gateway.js";

export async function evaluateAlerts(userId: string) {
  const alerts = await prisma.alert.findMany({ where: { userId, enabled: true } });
  if (!alerts.length) return;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { portfolios: { include: { positions: true } } },
  });
  const positions = user.portfolios[0]?.positions ?? [];
  const marked = positions.map(markPosition);
  const summary = await buildSummary(userId, positions);
  const now = Date.now();

  for (const alert of alerts) {
    if (alert.lastFiredAt && now - alert.lastFiredAt.getTime() < 60_000) continue;
    let current = 0;
    if (alert.kind === "PRICE") {
      const t = priceCache.get(alert.symbol ?? "");
      current = t?.last ?? 0;
    } else if (alert.kind === "POSITION_PNL_PCT") {
      const pos = marked.find((p) => p.symbol === alert.symbol || p.asset === alert.symbol);
      current = pos?.pnlPercent ?? 0;
    } else if (alert.kind === "PORTFOLIO_VALUE") {
      current = summary.totalValue;
    }
    const hit =
      (alert.operator === ">" || alert.operator === "gte") ? current > alert.threshold :
      (alert.operator === "<" || alert.operator === "lte") ? current < alert.threshold :
      current === alert.threshold;
    if (!hit) continue;
    await prisma.alert.update({ where: { id: alert.id }, data: { lastFiredAt: new Date() } });
    logger.info({ alert: alert.name }, "[Alert] fired");
    clientGateway.broadcast("alert", {
      id: alert.id,
      name: alert.name,
      kind: alert.kind,
      symbol: alert.symbol,
      current,
      threshold: alert.threshold,
      operator: alert.operator,
      channel: alert.channel,
    });
  }
}

export { usdToBase };
