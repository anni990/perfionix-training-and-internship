-- Non-destructive migration for Schedule Meeting enhancements:
-- adds module tracking, completed/cancelled states, idempotent request keys, and meeting notifications.

ALTER TYPE "StudentNotificationType" ADD VALUE IF NOT EXISTS 'MEETING_SCHEDULED';
ALTER TYPE "StudentNotificationType" ADD VALUE IF NOT EXISTS 'MEETING_UPDATED';
ALTER TYPE "StudentNotificationType" ADD VALUE IF NOT EXISTS 'MEETING_RESCHEDULED';
ALTER TYPE "StudentNotificationType" ADD VALUE IF NOT EXISTS 'MEETING_CANCELLED';

ALTER TABLE "TrainingMeeting"
  ADD COLUMN IF NOT EXISTS "module_id" TEXT,
  ADD COLUMN IF NOT EXISTS "module_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "client_request_id" TEXT,
  ADD COLUMN IF NOT EXISTS "is_completed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "is_cancelled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3);

-- Preserve any previously inactive meetings as cancelled without deleting records
UPDATE "TrainingMeeting"
SET "is_cancelled" = true,
    "cancelled_at" = COALESCE("cancelled_at", "updated_at")
WHERE "is_active" = false AND "is_cancelled" = false;

CREATE UNIQUE INDEX IF NOT EXISTS "TrainingMeeting_client_request_id_key"
  ON "TrainingMeeting"("client_request_id");

CREATE INDEX IF NOT EXISTS "TrainingMeeting_module_id_idx"
  ON "TrainingMeeting"("module_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TrainingMeeting_module_id_fkey'
  ) THEN
    ALTER TABLE "TrainingMeeting"
      ADD CONSTRAINT "TrainingMeeting_module_id_fkey"
      FOREIGN KEY ("module_id") REFERENCES "TrainingModule"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "StudentNotification"
  ADD COLUMN IF NOT EXISTS "meeting_id" TEXT;

CREATE INDEX IF NOT EXISTS "StudentNotification_meeting_id_idx"
  ON "StudentNotification"("meeting_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'StudentNotification_meeting_id_fkey'
  ) THEN
    ALTER TABLE "StudentNotification"
      ADD CONSTRAINT "StudentNotification_meeting_id_fkey"
      FOREIGN KEY ("meeting_id") REFERENCES "TrainingMeeting"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
