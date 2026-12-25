import "dotenv/config";
import { defineConfig, env } from "prisma/config";
import { normalizePostgresUrl } from "./src/lib/db-url";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Use the direct (unpooled) Neon connection for migrations when available.
    url: normalizePostgresUrl(
      process.env.DATABASE_URL_UNPOOLED || env("DATABASE_URL"),
    ),
  },
});
