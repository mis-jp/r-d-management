/**
 * Creates a tiny attachment on a task, verifies storage file exists,
 * checks unauth download returns 401, then cleans up.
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

const require = createRequire(join(root, "package.json"));
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const BASE = process.env.QA_BASE || "http://localhost:3001";

function ok(label, cond, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!cond) process.exitCode = 1;
}

async function withRetry(fn, attempts = 6) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 800 * 2 ** i));
    }
  }
  throw last;
}

const uploadRoot = join(root, process.env.UPLOAD_DIR || "storage/uploads");
mkdirSync(uploadRoot, { recursive: true });

let attachmentId = null;
let storageKey = null;

try {
  const admin = await withRetry(() =>
    prisma.user.findFirst({ where: { role: "ADMIN", isActive: true }, select: { id: true } }),
  );
  const task = await withRetry(() =>
    prisma.task.findFirst({
      where: { isArchived: false },
      select: { id: true, taskKey: true, assigneeId: true, status: true, isArchived: true },
    }),
  );
  ok("fixture task", !!task && !!admin, task?.taskKey);
  if (!task || !admin) throw new Error("missing fixtures");

  storageKey = `${randomBytes(16).toString("hex")}.txt`;
  const filePath = join(uploadRoot, storageKey);
  writeFileSync(filePath, "qa attachment acl smoke\n");

  const attachment = await withRetry(() =>
    prisma.attachment.create({
      data: {
        taskId: task.id,
        uploadedById: admin.id,
        fileName: "qa-acl.txt",
        storageKey,
        mimeType: "text/plain",
        sizeBytes: 24,
      },
    }),
  );
  attachmentId = attachment.id;
  ok("attachment row created", !!attachmentId);
  ok("file on disk", existsSync(filePath));

  const unauth = await fetch(`${BASE}/api/attachments/${attachmentId}`);
  ok("unauth download 401", unauth.status === 401, `status=${unauth.status}`);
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
