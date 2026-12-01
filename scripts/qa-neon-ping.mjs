/**
 * Neon connectivity smoke: repeated SELECT 1 with retry (mirrors app withDbRetry).
 */
import { createRequire } from "module";
import { existsSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    )
      v = v.slice(1, -1);
    process.env[m[1].trim()] = v;
  }
}
loadEnv(join(root, ".env"));
loadEnv(join(root, ".env.local"));

const require = createRequire(join(root, "package.json"));
const { PrismaClient } = require("@prisma/client");

function withParams(raw) {
  try {
    const url = new URL(raw);
    if (!url.searchParams.has("pgbouncer")) url.searchParams.set("pgbouncer", "true");
    if (!url.searchParams.has("statement_cache_size")) url.searchParams.set("statement_cache_size", "0");
    if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "2");
    if (!url.searchParams.has("connect_timeout")) url.searchParams.set("connect_timeout", "30");
    return url.toString();
  } catch {
    return raw;
  }
}

const prisma = new PrismaClient({
  datasources: { db: { url: withParams(process.env.DATABASE_URL) } },
});

async function withRetry(fn, attempts = 8) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      const msg = String(e.message || e);
      console.log(`retry ${i + 1}/${attempts}: ${msg.split("\n")[0]}`);
      try {
        await prisma.$disconnect();
        await prisma.$connect();
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, Math.min(800 * 2 ** i, 10000) + Math.random() * 400));
    }
  }
  throw last;
}

const t0 = Date.now();
try {
  const rows = await withRetry(() => prisma.$queryRaw`SELECT 1::int AS ok`);
  const users = await withRetry(() => prisma.user.count());
  const open = await withRetry(() =>
    prisma.task.count({
      where: { assigneeId: null, isArchived: false, status: "NOT_STARTED" },
    }),
  );
  console.log(`PASS  neon ping ok=${JSON.stringify(rows)} users=${users} open=${open} ${Date.now() - t0}ms`);
} catch (e) {
  console.error("FAIL  neon ping", e.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
