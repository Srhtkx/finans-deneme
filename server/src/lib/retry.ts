import { sleep } from "./rateLimiter.js";

export async function withBackoff<T>(
  fn: () => Promise<T>,
  opts?: { retries?: number; baseMs?: number; shouldRetry?: (err: unknown) => boolean },
): Promise<T> {
  const retries = opts?.retries ?? 4;
  const baseMs = opts?.baseMs ?? 400;
  const shouldRetry =
    opts?.shouldRetry ??
    ((err: unknown) => {
      const status = (err as { status?: number }).status;
      return status === 429 || status === 418 || (typeof status === "number" && status >= 500);
    });

  let last: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (i === retries || !shouldRetry(err)) throw err;
      const retryAfter = Number((err as { retryAfter?: number }).retryAfter ?? 0);
      const delay = retryAfter > 0 ? retryAfter * 1000 : baseMs * 2 ** i + Math.random() * 150;
      await sleep(delay);
    }
  }
  throw last;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}
