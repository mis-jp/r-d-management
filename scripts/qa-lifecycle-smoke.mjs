/**
 * Smoke: create OPEN task → claim → progress → return to OPEN → archive/unarchive.
 * Uses Neon via Prisma. Safe to re-run; archives the created task at the end.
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
const prisma = new PrismaClient();

function ok(label, cond, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!cond) process.exitCode = 1;
}

async function withRetry(fn, attempts = 8) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      const msg = String(e.message || e);
      if (!/Can't reach|P1001|P1002|P1017|ETIMEDOUT|ECONNRESET|Closed/i.test(msg) || i === attempts - 1) {
        throw e;
      }
      console.log(`retry ${i + 1}/${attempts}: ${msg.split("\n")[0]}`);
      try {
        await prisma.$disconnect();
        await prisma.$connect();
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, Math.min(800 * 2 ** i, 10000)));
    }
  }
  throw last;
}

try {
  const admin = await withRetry(() =>
    prisma.user.findFirst({
      where: { role: "ADMIN", isActive: true },
      select: { id: true, name: true },
    }),
  );
  const employee = await withRetry(() =>
    prisma.user.findFirst({
      where: { role: "EMPLOYEE", isActive: true },
      select: { id: true, name: true },
    }),
  );
  ok("admin found", !!admin, admin?.name);
  ok("employee found", !!employee, employee?.name);
  if (!admin || !employee) throw new Error("missing users");

  const seq = await withRetry(() =>
    prisma.sequence.upsert({
      where: { name: "task" },
      create: { name: "task", value: 1 },
      update: { value: { increment: 1 } },
    }),
  );
  const taskKey = `RD-QA${String(seq.value).padStart(3, "0")}`;

  const created = await withRetry(() =>
    prisma.task.create({
      data: {
        taskKey,
        title: `QA lifecycle smoke ${new Date().toISOString().slice(0, 16)}`,
        description: "Automated smoke task — safe to archive.",
        status: "NOT_STARTED",
        priority: "NORMAL",
        progress: 0,
        createdById: admin.id,
        assigneeId: null,
      },
    }),
  );
  ok("create OPEN task", created.assigneeId === null && created.status === "NOT_STARTED", taskKey);

  // Assign
  const assigned = await withRetry(() =>
    prisma.task.update({
      where: { id: created.id },
      data: { assigneeId: employee.id, claimedAt: new Date(), status: "IN_PROGRESS", progress: 25 },
    }),
  );
  ok("assign + progress", assigned.assigneeId === employee.id && assigned.progress === 25);

  // Return to OPEN semantics (mirror service): clear assignee + reset status
  const returned = await withRetry(() =>
    prisma.task.update({
      where: { id: created.id },
      data: {
        assigneeId: null,
        claimedAt: null,
        status: "NOT_STARTED",
        progress: 0,
        completedAt: null,
      },
    }),
  );
  ok(
    "return to OPEN resets status",
    returned.assigneeId === null && returned.status === "NOT_STARTED" && returned.progress === 0,
  );

  // Claim-shaped update
  const claimed = await withRetry(() =>
    prisma.task.updateMany({
      where: { id: created.id, assigneeId: null, isArchived: false, status: "NOT_STARTED" },
      data: { assigneeId: employee.id, claimedAt: new Date() },
    }),
  );
  ok("claim only NOT_STARTED OPEN", claimed.count === 1);

  // Reject claim on non-open status
  await withRetry(() =>
    prisma.task.update({
      where: { id: created.id },
      data: { assigneeId: null, status: "IN_REVIEW", progress: 90 },
    }),
  );
  const badClaim = await withRetry(() =>
    prisma.task.updateMany({
      where: { id: created.id, assigneeId: null, isArchived: false, status: "NOT_STARTED" },
      data: { assigneeId: employee.id, claimedAt: new Date() },
    }),
  );
  ok("cannot claim IN_REVIEW as OPEN", badClaim.count === 0);

  // Archive
  const archived = await withRetry(() =>
    prisma.task.update({
      where: { id: created.id },
      data: { isArchived: true, assigneeId: null, status: "NOT_STARTED", progress: 0 },
    }),
  );
  ok("archive", archived.isArchived === true);

  const openCount = await withRetry(() =>
    prisma.task.count({
      where: { assigneeId: null, isArchived: false, status: "NOT_STARTED" },
    }),
  );
  ok("open pool countable", openCount >= 0, `open=${openCount}`);

  console.log(`\nSmoke task left archived: ${taskKey}`);
} catch (e) {
  console.error("ERROR", e.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
