import { describe, expect, it } from "vitest";
import { parseSabahBody, sabahCode } from "./sabah.js";

const SAMPLE = `callbackRT({ "data" : "2026 | 9 | 1 | 13 | 36 | 37 | ~AKBNK|72,95|1,53|13:36|1.1|111|~GARAN|133,5|1,99|13:36|2.6|111|~THYAO|302,5|0,08|13:36|0.25|111|" })`;

describe("sabah BIST delayed feed", () => {
  it("parses bulk JSONP quotes", () => {
    const map = parseSabahBody(SAMPLE);
    expect(map.size).toBe(3);
    expect(map.get("THYAO")?.last).toBeCloseTo(302.5);
    expect(map.get("THYAO")?.changePct).toBeCloseTo(0.08);
    expect(map.get("AKBNK")?.last).toBeCloseTo(72.95);
  });

  it("maps internal symbols to Sabah codes", () => {
    expect(sabahCode("THYAO/TRY")).toBe("THYAO");
    expect(sabahCode("THYAO.IS")).toBe("THYAO");
  });
});
