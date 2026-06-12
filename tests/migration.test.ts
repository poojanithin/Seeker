import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/migrations/0001_initial.sql", "utf8");

describe("initial migration", () => {
  it("enables row-level security on tenant-owned tables", () => {
    for (const table of [
      "products",
      "known_products",
      "platform_connections",
      "signals",
      "conversations",
      "drafts",
      "analytics_events",
      "post_attempts"
    ]) {
      expect(migration).toContain(`alter table public.${table} enable row level security`);
    }
  });

  it("stores platform tokens only as ciphertext columns", () => {
    expect(migration).toContain("access_token_ciphertext text");
    expect(migration).toContain("refresh_token_ciphertext text");
    expect(migration).not.toContain("access_token text");
    expect(migration).not.toContain("refresh_token text");
  });

  it("models the two Scout queues and connector draft modes", () => {
    expect(migration).toContain("founder_distribution_pain");
    expect(migration).toContain("user_solution_pain");
    expect(migration).toContain("user_direct_recommendation");
  });
});
