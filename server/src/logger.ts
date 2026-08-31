import pino from "pino";
import { config } from "./config.js";

const SECRET_KEYS = /api[_-]?secret|secretkey|passphrase|password|authorization|encryption/i;

function redact(obj: unknown): unknown {
  if (obj == null) return obj;
  if (typeof obj === "string") {
    if (obj.length > 24 && /[A-Za-z0-9+/=]{24,}/.test(obj)) return "[redacted]";
    return obj;
  }
  if (Array.isArray(obj)) return obj.map(redact);
  if (typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = SECRET_KEYS.test(k) ? "[redacted]" : redact(v);
    }
    return out;
  }
  return obj;
}

export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      "apiSecret",
      "apiKey",
      "passphrase",
      "password",
      "secret",
      "authorization",
      "*.apiSecret",
      "*.apiKey",
      "*.passphrase",
    ],
    censor: "[redacted]",
  },
  transport:
    process.env.NODE_ENV === "production"
      ? undefined
      : { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } },
});

export function logProvider(provider: string, message: string, extra?: Record<string, unknown>) {
  logger.info({ provider, ...((redact(extra) as object) ?? {}) }, `[${provider}] ${message}`);
}
