import { config as loadEnv } from "dotenv";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: path.join(root, ".env") });

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required env var ${name}`);
  }
  return value;
}

const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";

let encryptionKey = process.env.ENCRYPTION_KEY ?? "";
if (!encryptionKey) {
  if (!mockMode) {
    throw new Error("ENCRYPTION_KEY is required when MOCK_MODE is false");
  }
  encryptionKey = randomBytes(32).toString("hex");
  // eslint-disable-next-line no-console
  console.warn("[config] ENCRYPTION_KEY missing; generated an ephemeral key for MOCK_MODE");
}

export const config = {
  mockMode,
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? "0.0.0.0",
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-jwt-secret",
  appOrigin: process.env.APP_ORIGIN ?? "http://localhost:5173",
  logLevel: process.env.LOG_LEVEL ?? "info",
  databaseUrl: process.env.DATABASE_URL ?? "file:./dev.db",
  encryptionKey,
  coingeckoKey: process.env.COINGECKO_API_KEY ?? "",
  coingeckoPlan: (process.env.COINGECKO_PLAN ?? "demo") as "demo" | "pro",
  envKeys: {
    binance: {
      apiKey: process.env.BINANCE_API_KEY ?? "",
      apiSecret: process.env.BINANCE_API_SECRET ?? "",
    },
    okx: {
      apiKey: process.env.OKX_API_KEY ?? "",
      apiSecret: process.env.OKX_API_SECRET ?? "",
      passphrase: process.env.OKX_PASSPHRASE ?? "",
    },
  },
};
