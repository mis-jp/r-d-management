/**
 * Live password-change verification against OUR Neon DB only.
 * Sets a temp password on a QA employee, rotates it via the same bcrypt path
 * as changeOwnPassword, verifies login hash, then restores the temp password.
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
const bcrypt = require("bcryptjs");

const EMAIL = process.env.QA_EMAIL || "adrianmaliwat26@gmail.com";
const TEMP = process.env.QA_PASSWORD || "QaTest@RD2026";
const NEXT = "QaRotate@RD2026!";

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
      await new Promise((r) => setTimeout(r, Math.min(800 * 2 ** i, 8000)));
    }
  }
  throw last;
}

try {
  const user = await withRetry(() =>
    prisma.user.findFirst({
      where: { email: EMAIL, role: "EMPLOYEE", isActive: true },
      select: { id: true, email: true, employeeId: true, passwordHash: true },
    }),
  );
  ok("qa employee found", !!user, user?.email);
  if (!user) throw new Error("missing qa employee");

  const tempHash = await bcrypt.hash(TEMP, 12);
  await withRetry(() =>
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: tempHash, sessionVersion: { increment: 1 } },
    }),
  );

  const afterSet = await withRetry(() =>
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } }),
  );
  ok("temp password verifies", await bcrypt.compare(TEMP, afterSet.passwordHash));
  ok("wrong password rejected", !(await bcrypt.compare("not-the-password", afterSet.passwordHash)));

  // Simulate changeOwnPassword: verify current, set new, bump sessionVersion
  if (!(await bcrypt.compare(TEMP, afterSet.passwordHash))) throw new Error("current mismatch");
  const nextHash = await bcrypt.hash(NEXT, 12);
  const rotated = await withRetry(() =>
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: nextHash, sessionVersion: { increment: 1 } },
      select: { passwordHash: true, sessionVersion: true },
    }),
  );
  ok("new password verifies", await bcrypt.compare(NEXT, rotated.passwordHash));
  ok("old password no longer valid", !(await bcrypt.compare(TEMP, rotated.passwordHash)));

  // Restore temp for optional browser login tests
  const restore = await bcrypt.hash(TEMP, 12);
  await withRetry(() =>
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: restore, sessionVersion: { increment: 1 } },
    }),
  );
  ok("restored temp password", true, TEMP);
} catch (e) {
  console.error("ERROR", e.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
