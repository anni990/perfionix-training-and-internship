-- Persistent In-App Student Assignment Notifications (Non-destructive)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StudentNotificationType') THEN
    CREATE TYPE "StudentNotificationType" AS ENUM (
      'ASSIGNMENT_PUBLISHED',
      'ASSIGNMENT_UPDATED',
      'ASSIGNMENT_DEADLINE_UPDATED',
      'ASSIGNMENT_ATTACHMENT_UPDATED',
      'ASSIGNMENT_SUBMISSION_SUCCESS'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "StudentNotification" (
  "id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "assignment_id" TEXT,
  "type" "StudentNotificationType" NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "is_read" BOOLEAN NOT NULL DEFAULT false,
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentNotification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentNotification_idempotency_key_key"
  ON "StudentNotification"("idempotency_key");
CREATE INDEX IF NOT EXISTS "StudentNotification_student_id_is_read_created_at_idx"
  ON "StudentNotification"("student_id", "is_read", "created_at");
CREATE INDEX IF NOT EXISTS "StudentNotification_student_id_created_at_idx"
  ON "StudentNotification"("student_id", "created_at");
CREATE INDEX IF NOT EXISTS "StudentNotification_assignment_id_idx"
  ON "StudentNotification"("assignment_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudentNotification_student_id_fkey') THEN
    ALTER TABLE "StudentNotification"
      ADD CONSTRAINT "StudentNotification_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "Student"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudentNotification_assignment_id_fkey') THEN
    ALTER TABLE "StudentNotification"
      ADD CONSTRAINT "StudentNotification_assignment_id_fkey"
      FOREIGN KEY ("assignment_id") REFERENCES "Assignment"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
