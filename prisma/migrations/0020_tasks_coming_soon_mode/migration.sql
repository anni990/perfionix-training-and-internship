ALTER TABLE "PaymentGatewaySettings"
ADD COLUMN IF NOT EXISTS "tasks_coming_soon_mode" BOOLEAN NOT NULL DEFAULT false;
