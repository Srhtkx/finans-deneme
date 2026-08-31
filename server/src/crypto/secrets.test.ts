import { describe, expect, it } from "vitest";
import { encryptSecret, decryptSecret } from "../crypto/secrets.js";
import { maskApiKey } from "@portfolio/shared";

describe("secret encryption", () => {
  it("roundtrips secrets", () => {
    const secret = "NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN";
    const enc = encryptSecret(secret);
    expect(enc).not.toContain(secret);
    expect(decryptSecret(enc)).toBe(secret);
  });

  it("masks api keys", () => {
    expect(maskApiKey("abcd8F21")).toMatch(/8F21$/);
    expect(maskApiKey("abcd8F21")).not.toContain("abcd");
  });
});
