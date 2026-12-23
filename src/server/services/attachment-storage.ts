import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {
  ATTACHMENT_ALLOWED_TYPES,
  ATTACHMENT_IMAGE_CONVERT_TYPES,
  ATTACHMENT_MAX_BYTES,
} from "@/lib/constants";
import { invalid } from "@/lib/errors";

const ALLOWED_EXTENSIONS = new Set([...Object.values(ATTACHMENT_ALLOWED_TYPES), ".jpeg", ".md"]);
const EXTENSION_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".avif": "image/avif",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".md": "text/markdown",
  ".zip": "application/zip",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Phones often omit MIME type; recover it from the file name before validation. */
export function normalizeUploadFile(file: File): File {
  const type = file.type.trim().toLowerCase();
  if (type && type !== "application/octet-stream") return file;
  const ext = path.extname(file.name).toLowerCase();
  const inferred = EXTENSION_MIME[ext];
  if (!inferred) return file;
  return new File([file], file.name, { type: inferred, lastModified: file.lastModified });
}

export type SavedUpload = {
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  data: Buffer;
};

function uploadRoot() {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || "storage/uploads");
}

function resolveKey(storageKey: string) {
  if (!/^[a-f0-9]{32}\.[a-z0-9]{2,5}$/.test(storageKey)) throw invalid("Invalid attachment reference.");
  return path.join(uploadRoot(), storageKey);
}

function canUseLocalDisk() {
  // Vercel serverless filesystems are read-only outside /tmp, and /tmp is not durable.
  return !process.env.VERCEL;
}

export function validateUpload(file: File) {
  const normalized = normalizeUploadFile(file);
  if (normalized.size === 0) throw invalid(`"${normalized.name}" is empty.`);
  if (normalized.size > ATTACHMENT_MAX_BYTES) {
    throw invalid(`"${normalized.name}" is larger than ${ATTACHMENT_MAX_BYTES / 1024 / 1024} MB.`);
  }
  const ext = path.extname(normalized.name).toLowerCase();
  const typeAllowed =
    normalized.type in ATTACHMENT_ALLOWED_TYPES || (normalized.type === "text/markdown" && ext === ".md");
  if (!typeAllowed || !ALLOWED_EXTENSIONS.has(ext)) {
    throw invalid(`"${normalized.name}" is not an allowed file type.`);
  }
}

function toAvifFileName(original: string) {
  const base = path.basename(original, path.extname(original)).slice(0, 240) || "image";
  return `${base}.avif`;
}

async function maybeWriteLocalCopy(storageKey: string, bytes: Buffer) {
  if (!canUseLocalDisk()) return;
  try {
    await mkdir(uploadRoot(), { recursive: true });
    await writeFile(resolveKey(storageKey), bytes);
  } catch (error) {
    console.error("[attachments] local disk copy skipped:", error);
  }
}

/**
 * Saves an attachment. Raster images (PNG/JPEG/WebP/GIF) are re-encoded to AVIF
 * so accomplishment photos take less disk and load faster in the browser.
 * Bytes are always returned so the caller can persist them in Postgres.
 */
export async function saveUpload(file: File): Promise<SavedUpload> {
  const normalized = normalizeUploadFile(file);
  validateUpload(normalized);
  const bytes = Buffer.from(await normalized.arrayBuffer());
  file = normalized;

  if (ATTACHMENT_IMAGE_CONVERT_TYPES.has(file.type) || file.type === "image/avif") {
    try {
      const avif = await sharp(bytes, { animated: false, failOn: "none" })
        .rotate()
        .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
        .avif({ quality: 55, effort: 4 })
        .toBuffer();
      const storageKey = `${randomBytes(16).toString("hex")}.avif`;
      await maybeWriteLocalCopy(storageKey, avif);
      return {
        storageKey,
        fileName: toAvifFileName(file.name),
        mimeType: "image/avif",
        sizeBytes: avif.byteLength,
        data: avif,
      };
    } catch {
      throw invalid(`"${file.name}" could not be converted to AVIF. Try another image.`);
    }
  }

  const ext = path.extname(file.name).toLowerCase();
  const storageKey = `${randomBytes(16).toString("hex")}${ext}`;
  await maybeWriteLocalCopy(storageKey, bytes);
  return {
    storageKey,
    fileName: path.basename(file.name).slice(0, 255),
    mimeType: file.type || "application/octet-stream",
    sizeBytes: file.size,
    data: bytes,
  };
}

export async function readUpload(storageKey: string, data?: Buffer | Uint8Array | null) {
  if (data && data.byteLength > 0) return Buffer.from(data);
  return readFile(resolveKey(storageKey));
}

export async function deleteUpload(storageKey: string) {
  if (!canUseLocalDisk()) return;
  await unlink(resolveKey(storageKey)).catch(() => undefined);
}

export function filesFromForm(formData: FormData, field = "attachments"): File[] {
  return formData
    .getAll(field)
    .filter((v): v is File => v instanceof File && v.size > 0)
    .map(normalizeUploadFile);
}
