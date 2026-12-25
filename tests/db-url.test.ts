import { describe, expect, it } from "vitest";
import { normalizePostgresUrl } from "@/lib/db-url";

describe("normalizePostgresUrl", () => {
  it("upgrades legacy sslmode aliases to verify-full", () => {
    expect(
      normalizePostgresUrl(
        "postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require",
      ),
    ).toBe(
      "postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=verify-full",
    );
    expect(
      normalizePostgresUrl(
        "postgres://user:pass@host/db?sslmode=prefer&channel_binding=require",
      ),
    ).toBe(
      "postgres://user:pass@host/db?sslmode=verify-full&channel_binding=require",
    );
    expect(
      normalizePostgresUrl("postgresql://user:pass@host/db?sslmode=verify-ca"),
    ).toBe("postgresql://user:pass@host/db?sslmode=verify-full");
  });

  it("preserves explicit libpq compat, verify-full, and local URLs", () => {
    const compat =
      "postgresql://user:pass@host/db?uselibpqcompat=true&sslmode=require";
    expect(normalizePostgresUrl(compat)).toBe(compat);

    const local = "postgresql://postgres:postgres@localhost:5432/handback_ptw";
    expect(normalizePostgresUrl(local)).toBe(local);

    const verified = "postgresql://user:pass@host/db?sslmode=verify-full";
    expect(normalizePostgresUrl(verified)).toBe(verified);

    expect(normalizePostgresUrl("not-a-url")).toBe("not-a-url");
  });
});
