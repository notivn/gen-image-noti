// Adapted from Ads-Agent-Simple drizzle.config.ts. pg-boss lives in schema "pgboss" (kept out of drizzle-kit).
import { defineConfig } from "drizzle-kit"

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
  schemaFilter: ["public"],
  casing: "snake_case",
  strict: true,
  verbose: true,
})
