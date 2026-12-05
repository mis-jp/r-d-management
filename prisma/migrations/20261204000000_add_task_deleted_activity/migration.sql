-- Additive: activity audit entry when an admin deletes a task they created.
-- Safe to re-run: skips if the label already exists (e.g. applied earlier via db push).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'ActivityAction'
      AND e.enumlabel = 'TASK_DELETED'
  ) THEN
    ALTER TYPE "ActivityAction" ADD VALUE 'TASK_DELETED';
  END IF;
END $$;
