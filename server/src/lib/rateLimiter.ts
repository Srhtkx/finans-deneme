export class ProviderRateLimiter {
  private tokens: number;
  private lastRefill: number;

  constructor(
    public readonly provider: string,
    private readonly capacity: number,
    private readonly refillPerMs: number,
  ) {
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }

  private refill() {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    if (elapsed <= 0) return;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
    this.lastRefill = now;
  }

  async acquire(weight = 1): Promise<void> {
    for (;;) {
      this.refill();
      if (this.tokens >= weight) {
        this.tokens -= weight;
        return;
      }
      const waitMs = Math.ceil((weight - this.tokens) / this.refillPerMs);
      await sleep(Math.min(Math.max(waitMs, 20), 5000));
    }
  }
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export const rateLimiters = {
  binance: new ProviderRateLimiter("binance", 6000, 6000 / 60_000),
  okx: new ProviderRateLimiter("okx", 20, 20 / 2000),
  coingecko: new ProviderRateLimiter("coingecko", 100, 100 / 60_000),
  bist: new ProviderRateLimiter("bist", 60, 60 / 60_000),
  tefas: new ProviderRateLimiter("tefas", 30, 30 / 60_000),
};
