-- Assignment Soft-Delete / Archival & Publish Idempotency (Non-destructive)

ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "client_request_id" TEXT;
ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "is_archived" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Assignment_client_request_id_key" ON "Assignment"("client_request_id");
CREATE INDEX IF NOT EXISTS "Assignment_is_archived_is_published_published_at_idx" ON "Assignment"("is_archived", "is_published", "published_at");
