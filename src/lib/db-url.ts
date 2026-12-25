const UPGRADE_SSL_MODES = new Set(["prefer", "require", "verify-ca"]);

/**
 * Explicitly upgrades legacy pg sslmode aliases (`prefer`, `require`, `verify-ca`)
 * to `verify-full` so pg v8/v9 keep strict TLS certificate verification without
 * emitting security deprecation warnings. Local URLs without sslmode stay untouched.
 */
export function normalizePostgresUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;

  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== "postgres:" &&
      parsed.protocol !== "postgresql:"
    ) {
      return rawUrl;
    }

    const compat = parsed.searchParams.get("uselibpqcompat");
    const sslMode = parsed.searchParams.get("sslmode");
    if (compat !== "true" && sslMode && UPGRADE_SSL_MODES.has(sslMode)) {
      parsed.searchParams.set("sslmode", "verify-full");
      return parsed.toString();
    }

    return rawUrl;
  } catch {
    return rawUrl;
  }
}
