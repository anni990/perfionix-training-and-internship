-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('Pending', 'Confirmed', 'Failed');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentStatus" ADD VALUE 'Success';
ALTER TYPE "PaymentStatus" ADD VALUE 'Failed';

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "cashfree_order_id" TEXT,
ADD COLUMN     "cashfree_payment_id" TEXT,
ADD COLUMN     "completed_at" TIMESTAMP(3),
ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "failure_reason" TEXT,
ADD COLUMN     "payment_method" TEXT,
ADD COLUMN     "payment_session_id" TEXT,
ALTER COLUMN "amount" SET DATA TYPE DECIMAL(10,2),
ALTER COLUMN "screenshot_url" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "registration_status" "RegistrationStatus" NOT NULL DEFAULT 'Pending';

-- CreateIndex
CREATE UNIQUE INDEX "Payment_cashfree_order_id_key" ON "Payment"("cashfree_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_cashfree_payment_id_key" ON "Payment"("cashfree_payment_id");

-- CreateIndex
CREATE INDEX "Payment_created_at_idx" ON "Payment"("created_at");
