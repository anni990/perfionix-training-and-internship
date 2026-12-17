-- Centralized Payment Gateway Settings with optimistic/atomic config versioning
CREATE TYPE "ActivePaymentGateway" AS ENUM ('CASHFREE', 'QR');

CREATE TABLE IF NOT EXISTS "PaymentGatewaySettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "active_payment_gateway" "ActivePaymentGateway" NOT NULL DEFAULT 'CASHFREE',
  "config_version" INTEGER NOT NULL DEFAULT 1,
  "updated_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentGatewaySettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "PaymentGatewaySettings" ("id", "active_payment_gateway", "config_version", "updated_by", "created_at", "updated_at")
VALUES ('default', 'CASHFREE', 1, 'system-default', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
