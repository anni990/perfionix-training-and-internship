-- Non-destructive migration adding Student Portal, Administrative Payment Verification,
-- Assignments/Submissions, Mentor Doubts, IST Training Meetings, and NotificationEvent tables.

-- CreateEnum
CREATE TYPE "PaymentVerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SubmissionReviewStatus" AS ENUM ('PENDING_REVIEW', 'GRADED', 'NEEDS_REVISION');

-- CreateEnum
CREATE TYPE "DoubtStatus" AS ENUM ('PENDING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM ('PAYMENT_APPROVED', 'PAYMENT_REJECTED');

-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('NOT_SENT', 'READY', 'CANCELLED');

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "approved_at" TIMESTAMP(3),
ADD COLUMN     "rejected_at" TIMESTAMP(3),
ADD COLUMN     "verification_status" "PaymentVerificationStatus" NOT NULL DEFAULT 'PENDING';

-- Preserve verification state for any previously manually-verified or rejected rows
UPDATE "Payment"
SET
  "verification_status" = 'APPROVED',
  "approved_at" = COALESCE("verified_at", "completed_at", "created_at")
WHERE "status" IN ('Verified', 'VERIFIED') AND "is_test_payment" = false;

UPDATE "Payment"
SET
  "verification_status" = 'REJECTED',
  "rejected_at" = COALESCE("verified_at", "created_at")
WHERE "status" IN ('Rejected', 'REJECTED');

-- CreateTable
CREATE TABLE "StudentSession" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "remember_me" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentVerificationLog" (
    "id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "previous_status" "PaymentVerificationStatus",
    "new_status" "PaymentVerificationStatus" NOT NULL,
    "admin_email" TEXT,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentVerificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL,
    "cycle_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "module_name" TEXT NOT NULL,
    "published_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline" TIMESTAMP(3),
    "max_marks" INTEGER NOT NULL DEFAULT 100,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentSubmission" (
    "id" TEXT NOT NULL,
    "assignment_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "github_url" TEXT NOT NULL,
    "branch_name" TEXT NOT NULL DEFAULT 'main',
    "note" TEXT,
    "status" "SubmissionReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "marks" INTEGER,
    "feedback" TEXT,
    "graded_by" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "graded_at" TIMESTAMP(3),

    CONSTRAINT "AssignmentSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MentorDoubt" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "cycle_id" TEXT,
    "assignment_id" TEXT,
    "module_name" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "screenshot_url" TEXT,
    "status" "DoubtStatus" NOT NULL DEFAULT 'PENDING',
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MentorDoubt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoubtReply" (
    "id" TEXT NOT NULL,
    "doubt_id" TEXT NOT NULL,
    "author_role" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoubtReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingMeeting" (
    "id" TEXT NOT NULL,
    "cycle_id" TEXT,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "meeting_date_ist" TEXT NOT NULL,
    "start_time_ist" TEXT NOT NULL,
    "end_time_ist" TEXT NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "meeting_link" TEXT NOT NULL,
    "instructor_name" TEXT NOT NULL DEFAULT 'Perfionix AI Mentor',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationEvent" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "payment_id" TEXT,
    "event_type" "NotificationEventType" NOT NULL,
    "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'NOT_SENT',
    "recipient_email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "html_body" TEXT NOT NULL,
    "text_body" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudentSession_token_hash_key" ON "StudentSession"("token_hash");
CREATE INDEX "StudentSession_student_id_idx" ON "StudentSession"("student_id");
CREATE INDEX "StudentSession_expires_at_idx" ON "StudentSession"("expires_at");

CREATE INDEX "PaymentVerificationLog_payment_id_created_at_idx" ON "PaymentVerificationLog"("payment_id", "created_at");
CREATE INDEX "PaymentVerificationLog_student_id_created_at_idx" ON "PaymentVerificationLog"("student_id", "created_at");

CREATE INDEX "Assignment_cycle_id_is_published_idx" ON "Assignment"("cycle_id", "is_published");
CREATE INDEX "Assignment_deadline_idx" ON "Assignment"("deadline");

CREATE INDEX "AssignmentSubmission_student_id_idx" ON "AssignmentSubmission"("student_id");
CREATE INDEX "AssignmentSubmission_status_idx" ON "AssignmentSubmission"("status");
CREATE UNIQUE INDEX "AssignmentSubmission_assignment_id_student_id_key" ON "AssignmentSubmission"("assignment_id", "student_id");

CREATE INDEX "MentorDoubt_student_id_status_idx" ON "MentorDoubt"("student_id", "status");
CREATE INDEX "MentorDoubt_cycle_id_status_idx" ON "MentorDoubt"("cycle_id", "status");
CREATE INDEX "MentorDoubt_created_at_idx" ON "MentorDoubt"("created_at");

CREATE INDEX "DoubtReply_doubt_id_created_at_idx" ON "DoubtReply"("doubt_id", "created_at");

CREATE INDEX "TrainingMeeting_cycle_id_starts_at_idx" ON "TrainingMeeting"("cycle_id", "starts_at");
CREATE INDEX "TrainingMeeting_is_active_starts_at_idx" ON "TrainingMeeting"("is_active", "starts_at");

CREATE INDEX "NotificationEvent_student_id_created_at_idx" ON "NotificationEvent"("student_id", "created_at");
CREATE INDEX "NotificationEvent_event_type_status_idx" ON "NotificationEvent"("event_type", "status");

CREATE INDEX "Payment_verification_status_idx" ON "Payment"("verification_status");

-- AddForeignKey
ALTER TABLE "StudentSession" ADD CONSTRAINT "StudentSession_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentVerificationLog" ADD CONSTRAINT "PaymentVerificationLog_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentVerificationLog" ADD CONSTRAINT "PaymentVerificationLog_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "RegistrationCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssignmentSubmission" ADD CONSTRAINT "AssignmentSubmission_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssignmentSubmission" ADD CONSTRAINT "AssignmentSubmission_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MentorDoubt" ADD CONSTRAINT "MentorDoubt_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MentorDoubt" ADD CONSTRAINT "MentorDoubt_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "RegistrationCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MentorDoubt" ADD CONSTRAINT "MentorDoubt_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "Assignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DoubtReply" ADD CONSTRAINT "DoubtReply_doubt_id_fkey" FOREIGN KEY ("doubt_id") REFERENCES "MentorDoubt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingMeeting" ADD CONSTRAINT "TrainingMeeting_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "RegistrationCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "NotificationEvent" ADD CONSTRAINT "NotificationEvent_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationEvent" ADD CONSTRAINT "NotificationEvent_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
