-- Add ASSIGNMENT_EVALUATED to StudentNotificationType enum safely
ALTER TYPE "StudentNotificationType" ADD VALUE IF NOT EXISTS 'ASSIGNMENT_EVALUATED';

-- Index AssignmentSubmission by submitted_at for fast recent-first pagination
CREATE INDEX IF NOT EXISTS "AssignmentSubmission_submitted_at_idx" ON "AssignmentSubmission"("submitted_at");

-- Lightweight in-app AdminNotification table for student submission alerts
CREATE TABLE IF NOT EXISTS "AdminNotification" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'SUBMISSION_RECEIVED',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "student_id" TEXT,
    "assignment_id" TEXT,
    "submission_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminNotification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AdminNotification_idempotency_key_key" ON "AdminNotification"("idempotency_key");
CREATE INDEX IF NOT EXISTS "AdminNotification_is_read_created_at_idx" ON "AdminNotification"("is_read", "created_at");
CREATE INDEX IF NOT EXISTS "AdminNotification_created_at_idx" ON "AdminNotification"("created_at");
CREATE INDEX IF NOT EXISTS "AdminNotification_submission_id_idx" ON "AdminNotification"("submission_id");
