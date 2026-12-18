-- Non-destructive migration for Students Doubts management:
-- records responsible admin (`resolved_by`) and doubt notification types/relations.

ALTER TYPE "StudentNotificationType" ADD VALUE IF NOT EXISTS 'DOUBT_REPLIED';
ALTER TYPE "StudentNotificationType" ADD VALUE IF NOT EXISTS 'DOUBT_RESOLVED';

ALTER TABLE "MentorDoubt"
  ADD COLUMN IF NOT EXISTS "resolved_by" TEXT;

ALTER TABLE "StudentNotification"
  ADD COLUMN IF NOT EXISTS "doubt_id" TEXT;

CREATE INDEX IF NOT EXISTS "StudentNotification_doubt_id_idx"
  ON "StudentNotification"("doubt_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'StudentNotification_doubt_id_fkey'
  ) THEN
    ALTER TABLE "StudentNotification"
      ADD CONSTRAINT "StudentNotification_doubt_id_fkey"
      FOREIGN KEY ("doubt_id") REFERENCES "MentorDoubt"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
