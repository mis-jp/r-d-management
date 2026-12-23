/**
 * Creates or updates the `creatives` schema from prisma/schema.prisma (same tables as R&D in `public`).
 * Only the `creatives` schema is touched. The repo's SQL migrations are MySQL-era, so this uses `db push`.
 * Run: node --env-file=.env --env-file-if-exists=.env.local scripts/migrate-creatives.mjs
 */
import { spawnSync } from "node:child_process";

const raw =
  process.env.DIRECT_URL?.trim() ||
  process.env.DATABASE_URL_UNPOOLED?.trim() ||
  process.env.DATABASE_URL?.trim();
if (!raw) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const url = new URL(raw);
// Schema changes need a direct connection, not the PgBouncer pooler.
if (url.hostname.includes("-pooler.")) url.hostname = url.hostname.replace("-pooler.", ".");
url.searchParams.delete("pgbouncer");
url.searchParams.set("schema", "creatives");

const env = { ...process.env, DATABASE_URL: url.toString() };
const prisma = (args, input) =>
  spawnSync(process.execPath, ["node_modules/prisma/build/index.js", ...args], {
    stdio: input ? ["pipe", "inherit", "inherit"] : "inherit",
    input,
    env,
  });

// Leftover bookkeeping from a failed `migrate deploy` attempt; the creatives schema has no data.
const cleanup = prisma(
  ["db", "execute", "--schema", "prisma/schema.prisma", "--stdin"],
  'DROP TABLE IF EXISTS "creatives"."_prisma_migrations";',
);
if (cleanup.status !== 0) process.exit(cleanup.status ?? 1);

const push = prisma(["db", "push", "--skip-generate"]);
process.exit(push.status ?? 1);
