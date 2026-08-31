/**
 * Removes mock/demo synced portfolio data; keeps manual user positions & trades.
 * Run: npx tsx server/src/purgeMockPortfolio.ts
 */
import { prisma } from "./prisma.js";

async function main() {
  const fakePos = await prisma.position.deleteMany({ where: { isManual: false } });
  const conns = await prisma.exchangeConnection.deleteMany({
    where: { provider: { in: ["binance", "okx", "coingecko"] } },
  });
  const txs = await prisma.transaction.deleteMany({
    where: {
      provider: { in: ["binance", "okx", "coingecko"] },
      NOT: { externalId: { startsWith: "manual-" } },
    },
  });
  const snaps = await prisma.portfolioSnapshot.deleteMany();
  const alerts = await prisma.alert.deleteMany({
    where: { name: { contains: "BTC >" } },
  });

  const remaining = await prisma.position.groupBy({
    by: ["provider", "isManual"],
    _count: true,
  });

  console.log({
    deleted: {
      positions: fakePos.count,
      connections: conns.count,
      transactions: txs.count,
      snapshots: snaps.count,
      alerts: alerts.count,
    },
    remainingPositions: remaining,
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
