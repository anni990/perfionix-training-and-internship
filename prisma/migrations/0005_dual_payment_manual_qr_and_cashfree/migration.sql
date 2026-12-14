-- CreateEnum
CREATE TYPE "PaymentChannel" AS ENUM ('MANUAL_QR', 'CASHFREE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentStatus" ADD VALUE 'PENDING_VERIFICATION';
ALTER TYPE "PaymentStatus" ADD VALUE 'VERIFIED';
ALTER TYPE "PaymentStatus" ADD VALUE 'REJECTED';
ALTER TYPE "PaymentStatus" ADD VALUE 'SUCCESS';
ALTER TYPE "PaymentStatus" ADD VALUE 'FAILED';
ALTER TYPE "PaymentStatus" ADD VALUE 'PENDING';

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "payment_channel" "PaymentChannel" NOT NULL DEFAULT 'CASHFREE',
ADD COLUMN     "upi_utr" TEXT,
ADD COLUMN     "verified_by" TEXT;

-- Preserve channel classification for any legacy manual screenshot records
UPDATE "Payment"
SET "payment_channel" = 'MANUAL_QR'
WHERE "cashfree_order_id" IS NULL AND "screenshot_url" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Payment_upi_utr_key" ON "Payment"("upi_utr");

-- CreateIndex
CREATE INDEX "Payment_payment_channel_idx" ON "Payment"("payment_channel");
