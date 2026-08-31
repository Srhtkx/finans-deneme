import { describe, expect, it } from "vitest";
import { searchTefasFundsSync } from "./client.js";

describe("TEFAS fund search", () => {
  it("returns featured funds immediately without waiting for TEFAS", () => {
    const rows = searchTefasFundsSync("");
    expect(rows).not.toBeNull();
    expect(rows!.some((f) => f.code === "YAC")).toBe(true);
    expect(rows!.length).toBeGreaterThanOrEqual(6);
  });
});
