/**
 * Copy local upload files into Attachment.data for rows that still have no bytes.
 * Safe to re-run. Does not print secrets.
 */
import { existsSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "package.json"));
const { PrismaClient } = require("@prisma/client");

function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[m[1].trim()]) process.env[m[1].trim()] = v;
  }
}

loadEnv(join(root, ".env"));

const prisma = new PrismaClient();
const uploadDir = join(root, process.env.UPLOAD_DIR || "storage/uploads");

const columns = await prisma.$queryRawUnsafe(
  `SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'Attachment' ORDER BY ordinal_position`,
);
console.log("columns", columns);

const rows = await prisma.attachment.findMany({
  select: { id: true, storageKey: true, fileName: true, sizeBytes: true, data: true },
});

let filled = 0;
let missing = 0;
for (const row of rows) {
  const hasData = !!(row.data && row.data.length);
  const localPath = join(uploadDir, row.storageKey);
  const localExists = existsSync(localPath);
  console.log(
    `${row.fileName} key=${row.storageKey} size=${row.sizeBytes} hasData=${hasData} local=${localExists}`,
  );
  if (hasData) continue;
  if (!localExists) {
    missing += 1;
    continue;
  }
  const bytes = readFileSync(localPath);
  await prisma.attachment.update({
    where: { id: row.id },
    data: { data: bytes, sizeBytes: bytes.byteLength },
  });
  filled += 1;
}

console.log(`backfilled=${filled} stillMissing=${missing} total=${rows.length}`);
await prisma.$disconnect();
