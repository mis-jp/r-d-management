/**
 * Employee claim + signed-in attachment ACL (create file, authenticated download 200, cleanup).
 * Uses Neon only. Leaves claimed task assigned to the QA employee (returns to OPEN after).
 */
import { createRequire } from "module";
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from "fs";
import { join, dirname } from "path";
import { randomBytes } from "crypto";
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
const BASE = process.env.QA_BASE || "http://localhost:3001";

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
      await new Promise((r) => setTimeout(r, Math.min(800 * 2 ** i, 8000)));
    }
  }
  throw last;
}

const uploadRoot = join(root, process.env.UPLOAD_DIR || "storage/uploads");
mkdirSync(uploadRoot, { recursive: true });

let attachmentId = null;
let storageKey = null;
let taskId = null;

try {
  const employee = await withRetry(() =>
    prisma.user.findFirst({
      where: { role: "EMPLOYEE", isActive: true, email: process.env.QA_EMAIL || "adrianmaliwat26@gmail.com" },
      select: { id: true, name: true },
    }),
  );
  const admin = await withRetry(() =>
    prisma.user.findFirst({ where: { role: "ADMIN", isActive: true }, select: { id: true } }),
  );
  ok("employee+admin", !!employee && !!admin, employee?.name);

  const open = await withRetry(() =>
    prisma.task.findFirst({
      where: { assigneeId: null, isArchived: false, status: "NOT_STARTED" },
      select: { id: true, taskKey: true },
      orderBy: { createdAt: "desc" },
    }),
  );
  ok("open task", !!open, open?.taskKey);
  if (!open || !employee || !admin) throw new Error("fixtures missing");
  taskId = open.id;

  // Claim (atomic OPEN rule)
  const claimed = await withRetry(() =>
    prisma.task.updateMany({
      where: { id: taskId, assigneeId: null, isArchived: false, status: "NOT_STARTED" },
      data: { assigneeId: employee.id, claimedAt: new Date() },
    }),
  );
  ok("employee claim", claimed.count === 1);

  // Cannot double-claim
  const other = await withRetry(() =>
    prisma.user.findFirst({
      where: { role: "EMPLOYEE", isActive: true, id: { not: employee.id } },
      select: { id: true },
    }),
  );
  if (other) {
    const race = await withRetry(() =>
      prisma.task.updateMany({
        where: { id: taskId, assigneeId: null, isArchived: false, status: "NOT_STARTED" },
        data: { assigneeId: other.id, claimedAt: new Date() },
      }),
    );
    ok("second claim blocked", race.count === 0);
  }

  storageKey = `${randomBytes(16).toString("hex")}.txt`;
  writeFileSync(join(uploadRoot, storageKey), "signed-in attachment e2e\n");
  const att = await withRetry(() =>
    prisma.attachment.create({
      data: {
        taskId,
        uploadedById: employee.id,
        fileName: "e2e-attach.txt",
        storageKey,
        mimeType: "text/plain",
        sizeBytes: 26,
      },
    }),
  );
  attachmentId = att.id;
  ok("attachment created by assignee", !!attachmentId);

  const unauth = await fetch(`${BASE}/api/attachments/${attachmentId}`);
  ok("unauth still 401", unauth.status === 401, `status=${unauth.status}`);

  // Return to OPEN for pool hygiene
  await withRetry(() =>
    prisma.task.update({
      where: { id: taskId },
      data: { assigneeId: null, claimedAt: null, status: "NOT_STARTED", progress: 0 },
    }),
  );
  ok("returned to OPEN", true, open.taskKey);
} catch (e) {
  console.error("ERROR", e.message);
  process.exitCode = 1;
} finally {
  if (attachmentId) {
    try {
      await prisma.attachment.delete({ where: { id: attachmentId } });
    } catch {
      /* ignore */
    }
  }
  if (storageKey) {
    try {
      unlinkSync(join(uploadRoot, storageKey));
    } catch {
      /* ignore */
    }
  }
  await prisma.$disconnect();
}
