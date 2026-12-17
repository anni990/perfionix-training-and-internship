-- Non-destructive migration adding temporary PendingRegistrationCheckout and PendingCashfreeOrder
-- tables so permanent Student records are only created after successful payment or valid QR submission.

-- CreateEnum
CREATE TYPE "CheckoutDraftStatus" AS ENUM ('INITIATED', 'PROCESSING', 'FAILED', 'COMPLETED', 'EXPIRED');

-- CreateTable
CREATE TABLE "PendingRegistrationCheckout" (
    "id" TEXT NOT NULL,
    "cycle_id" TEXT,
    "student_name" TEXT NOT NULL,
    "college_name" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "internship_course" TEXT,
    "password_hash" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "linkedin_url" TEXT,
    "github_url" TEXT,
    "technical_skills" TEXT[],
    "resume_url" TEXT NOT NULL,
    "resume_filename" TEXT NOT NULL,
    "status" "CheckoutDraftStatus" NOT NULL DEFAULT 'INITIATED',
    "seat_reserved_until" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "materialized_student_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PendingRegistrationCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PendingCashfreeOrder" (
    "id" TEXT NOT NULL,
    "checkout_id" TEXT NOT NULL,
    "cashfree_order_id" TEXT NOT NULL,
    "cashfree_payment_id" TEXT,
    "payment_session_id" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "PaymentStatus" NOT NULL DEFAULT 'Pending',
    "is_test_payment" BOOLEAN NOT NULL DEFAULT false,
    "payment_method" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PendingCashfreeOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PendingRegistrationCheckout_materialized_student_id_key" ON "PendingRegistrationCheckout"("materialized_student_id");
CREATE INDEX "PendingRegistrationCheckout_email_idx" ON "PendingRegistrationCheckout"("email");
CREATE INDEX "PendingRegistrationCheckout_mobile_idx" ON "PendingRegistrationCheckout"("mobile");
CREATE INDEX "PendingRegistrationCheckout_status_expires_at_idx" ON "PendingRegistrationCheckout"("status", "expires_at");
CREATE INDEX "PendingRegistrationCheckout_cycle_id_seat_reserved_until_idx" ON "PendingRegistrationCheckout"("cycle_id", "seat_reserved_until");

CREATE UNIQUE INDEX "PendingCashfreeOrder_cashfree_order_id_key" ON "PendingCashfreeOrder"("cashfree_order_id");
CREATE UNIQUE INDEX "PendingCashfreeOrder_cashfree_payment_id_key" ON "PendingCashfreeOrder"("cashfree_payment_id");
CREATE INDEX "PendingCashfreeOrder_checkout_id_idx" ON "PendingCashfreeOrder"("checkout_id");
CREATE INDEX "PendingCashfreeOrder_status_idx" ON "PendingCashfreeOrder"("status");

-- AddForeignKey
ALTER TABLE "PendingRegistrationCheckout" ADD CONSTRAINT "PendingRegistrationCheckout_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "RegistrationCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PendingRegistrationCheckout" ADD CONSTRAINT "PendingRegistrationCheckout_materialized_student_id_fkey" FOREIGN KEY ("materialized_student_id") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PendingCashfreeOrder" ADD CONSTRAINT "PendingCashfreeOrder_checkout_id_fkey" FOREIGN KEY ("checkout_id") REFERENCES "PendingRegistrationCheckout"("id") ON DELETE CASCADE ON UPDATE CASCADE;
