import { describe, expect, it } from "vitest";
import { withBackoff, HttpError } from "./retry.js";
import { ProviderRateLimiter } from "./rateLimiter.js";

describe("retry / backoff", () => {
  it("retries on 429 then succeeds", async () => {
    let n = 0;
    const result = await withBackoff(
      async () => {
        n += 1;
        if (n < 3) throw new HttpError(429, "limited", 0);
        return "ok";
      },
      { retries: 4, baseMs: 1 },
    );
    expect(result).toBe("ok");
    expect(n).toBe(3);
  });

  it("does not retry client errors", async () => {
    await expect(
      withBackoff(async () => {
        throw new HttpError(400, "bad");
      }, { retries: 2, baseMs: 1 }),
    ).rejects.toBeInstanceOf(HttpError);
  });
});

describe("rate limiter", () => {
  it("allows bursts up to capacity", async () => {
    const lim = new ProviderRateLimiter("test", 2, 10);
    const t0 = Date.now();
    await lim.acquire();
    await lim.acquire();
    expect(Date.now() - t0).toBeLessThan(50);
  });
});
