import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, secretFingerprint } from "@/lib/security/crypto";
import { sha256Hex, timingSafeEqualHex } from "@/lib/security/hash";

describe("secret crypto", () => {
  it("round-trips encrypted values and does not expose plaintext", () => {
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    const encrypted = encryptSecret("reddit-refresh-token");

    expect(encrypted).not.toContain("reddit-refresh-token");
    expect(decryptSecret(encrypted)).toBe("reddit-refresh-token");
  });

  it("creates stable non-secret fingerprints", () => {
    expect(secretFingerprint("token")).toBe(secretFingerprint("token"));
    expect(secretFingerprint("token")).not.toBe(secretFingerprint("other"));
  });
});

describe("token hashing", () => {
  it("compares sha256 hashes with equal length timing-safe comparison", () => {
    const hash = sha256Hex("owner-token");

    expect(timingSafeEqualHex(hash, sha256Hex("owner-token"))).toBe(true);
    expect(timingSafeEqualHex(hash, sha256Hex("wrong-token"))).toBe(false);
    expect(timingSafeEqualHex(hash, "not-hex")).toBe(false);
  });
});
