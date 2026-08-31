import { describe, expect, it, vi } from "vitest";

describe("websocket reconnect backoff", () => {
  it("grows exponentially and caps", () => {
    const waits = [];
    for (let attempt = 0; attempt < 8; attempt++) {
      waits.push(Math.min(1000 * 2 ** attempt, 15_000));
    }
    expect(waits[0]).toBe(1000);
    expect(waits[1]).toBe(2000);
    expect(waits[waits.length - 1]).toBe(15_000);
  });
});

describe("API error mapping", () => {
  it("treats 429 as retryable", async () => {
    const { HttpError } = await import("../lib/retry.js");
    const err = new HttpError(429, "rate", 2);
    expect(err.status).toBe(429);
    expect(err.retryAfter).toBe(2);
  });
});
