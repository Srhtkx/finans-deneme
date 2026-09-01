import bcrypt from "bcryptjs";
import { prisma } from "./prisma.js";

/** Creates login only — no fake Binance/OKX holdings. Does not wipe existing user data. */
async function seed() {
  const existing = await prisma.user.findUnique({ where: { email: "demo@local" } });
  if (existing) {
    console.log("demo@local already exists — skipped wipe. Use purgeMockPortfolio to remove mock holdings.");
    return;
  }

  const user = await prisma.user.create({
    data: {
      email: "demo@local",
      passwordHash: await bcrypt.hash("demo", 10),
      displayName: "Demo",
      baseCurrency: "TRY",
      costMethod: "FIFO",
    },
  });

  await prisma.portfolio.create({
    data: { userId: user.id, name: "Ana Portföy", isDefault: true },
  });

  await prisma.providerStatus.createMany({
    data: [
      { provider: "bist", status: "ok", lastSuccessAt: new Date(), lastMessage: "sabah delayed + iş yatırım" },
      { provider: "tefas", status: "ok", lastSuccessAt: new Date(), lastMessage: "ready" },
      { provider: "coingecko", status: "ok", lastSuccessAt: new Date(), lastMessage: "fx" },
    ],
    skipDuplicates: true,
  });

  console.log("Created empty demo user demo@local / demo (no mock positions)");
}

seed()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
