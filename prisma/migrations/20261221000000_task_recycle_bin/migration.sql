-- Recycle bin: deleted tasks stay restorable for 30 days, then they are purged.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'ActivityAction'
      AND e.enumlabel = 'TASK_BINNED'
  ) THEN
    ALTER TYPE "ActivityAction" ADD VALUE 'TASK_BINNED';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'ActivityAction'
      AND e.enumlabel = 'TASK_RESTORED'
  ) THEN
    ALTER TYPE "ActivityAction" ADD VALUE 'TASK_RESTORED';
  END IF;
END $$;

ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS "deletedById" TEXT;

CREATE INDEX IF NOT EXISTS "Task_deletedAt_idx" ON "Task"("deletedAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Task_deletedById_fkey'
  ) THEN
    ALTER TABLE "Task"
      ADD CONSTRAINT "Task_deletedById_fkey"
      FOREIGN KEY ("deletedById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
