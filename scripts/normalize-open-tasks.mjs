/**
 * One-shot data fix: unassigned non-closed tasks that are not NOT_STARTED
 * are reset to NOT_STARTED / progress 0 so they match OPEN claim rules.
 * Read/write only our app Neon DB.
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

const require = createRequire(join(root, "package.json"));
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function withRetry(fn, attempts = 6) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      console.log(`retry ${i + 1}/${attempts}: ${String(e.message).split("\n")[0]}`);
      await new Promise((r) => setTimeout(r, 800 * 2 ** i));
    }
  }
  throw last;
}

const result = await withRetry(() =>
  prisma.task.updateMany({
    where: {
      assigneeId: null,
      isArchived: false,
      status: { in: ["IN_PROGRESS", "IN_REVIEW", "ON_HOLD"] },
    },
    data: { status: "NOT_STARTED", progress: 0, completedAt: null },
  }),
);
console.log(`Normalized ${result.count} unassigned tasks to NOT_STARTED for OPEN pool.`);
await prisma.$disconnect();
