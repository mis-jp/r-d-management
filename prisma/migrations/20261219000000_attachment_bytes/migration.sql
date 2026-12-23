-- Store attachment bytes in Postgres. Vercel cannot keep files on local disk.
ALTER TABLE "Attachment" ADD COLUMN IF NOT EXISTS "data" BYTEA;
