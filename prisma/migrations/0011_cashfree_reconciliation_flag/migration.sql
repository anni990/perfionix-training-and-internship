-- Add non-destructive reconciliation fields for late post-expiry Cashfree payments when batch capacity is already full
ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "reconciliation_required" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "reconciliation_note" TEXT;

CREATE INDEX IF NOT EXISTS "Payment_reconciliation_required_idx"
  ON "Payment"("reconciliation_required");
