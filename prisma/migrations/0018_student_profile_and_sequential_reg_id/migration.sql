-- Non-destructive transactional migration for:
-- 1. Student editable profile fields (academic_year, profile_image_url, profile_image_public_id, profile_image_updated_at)
-- 2. Sequential unique Registration IDs (PERFIONIX001, PERFIONIX002, ...)
-- 3. Old-to-new registration ID mapping table and email/mobile contact verification table

ALTER TABLE "Student"
  ADD COLUMN IF NOT EXISTS "registration_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_year" TEXT,
  ADD COLUMN IF NOT EXISTS "profile_image_url" TEXT,
  ADD COLUMN IF NOT EXISTS "profile_image_public_id" TEXT,
  ADD COLUMN IF NOT EXISTS "profile_image_updated_at" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Student_registration_id_key"
  ON "Student"("registration_id");

CREATE TABLE IF NOT EXISTS "RegistrationIdSequence" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "next_number" INTEGER NOT NULL DEFAULT 1,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RegistrationIdSequence_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "StudentRegistrationIdMapping" (
  "id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "old_registration_id" TEXT NOT NULL,
  "new_registration_id" TEXT NOT NULL,
  "migrated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentRegistrationIdMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentRegistrationIdMapping_student_id_key"
  ON "StudentRegistrationIdMapping"("student_id");

CREATE UNIQUE INDEX IF NOT EXISTS "StudentRegistrationIdMapping_new_registration_id_key"
  ON "StudentRegistrationIdMapping"("new_registration_id");

CREATE INDEX IF NOT EXISTS "StudentRegistrationIdMapping_old_registration_id_idx"
  ON "StudentRegistrationIdMapping"("old_registration_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'StudentRegistrationIdMapping_student_id_fkey'
  ) THEN
    ALTER TABLE "StudentRegistrationIdMapping"
      ADD CONSTRAINT "StudentRegistrationIdMapping_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "Student"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "StudentContactVerification" (
  "id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "target_type" TEXT NOT NULL,
  "target_value" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentContactVerification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StudentContactVerification_student_id_target_type_created_at_idx"
  ON "StudentContactVerification"("student_id", "target_type", "created_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'StudentContactVerification_student_id_fkey'
  ) THEN
    ALTER TABLE "StudentContactVerification"
      ADD CONSTRAINT "StudentContactVerification_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "Student"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Idempotent sequential assignment for existing successfully registered students
DO $$
DECLARE
  v_seq INTEGER;
  v_max_existing INTEGER;
  v_new_code TEXT;
  rec RECORD;
BEGIN
  INSERT INTO "RegistrationIdSequence" ("id", "next_number", "updated_at")
  VALUES ('default', 1, NOW())
  ON CONFLICT ("id") DO NOTHING;

  -- Lock sequence row for concurrency safety
  SELECT "next_number" INTO v_seq
  FROM "RegistrationIdSequence"
  WHERE "id" = 'default'
  FOR UPDATE;

  SELECT COALESCE(
    MAX(
      CASE
        WHEN "registration_id" ~ '^PERFIONIX[0-9]+$'
          THEN SUBSTRING("registration_id" FROM '^PERFIONIX([0-9]+)$')::INTEGER
        ELSE 0
      END
    ),
    0
  )
  INTO v_max_existing
  FROM "Student";

  IF v_seq <= v_max_existing THEN
    v_seq := v_max_existing + 1;
  END IF;

  -- Assign sequentially to existing Confirmed / approved students that do not yet have a registration_id
  FOR rec IN
    SELECT s."id"
    FROM "Student" s
    WHERE s."registration_id" IS NULL
      AND (
        s."registration_status" = 'Confirmed'
        OR EXISTS (
          SELECT 1
          FROM "Payment" p
          WHERE p."student_id" = s."id"
            AND p."verification_status" = 'APPROVED'
            AND p."is_test_payment" = false
        )
      )
    ORDER BY s."created_at" ASC, s."id" ASC
  LOOP
    v_new_code := 'PERFIONIX' || LPAD(v_seq::TEXT, 3, '0');

    UPDATE "Student"
    SET "registration_id" = v_new_code
    WHERE "id" = rec."id" AND "registration_id" IS NULL;

    INSERT INTO "StudentRegistrationIdMapping" (
      "id",
      "student_id",
      "old_registration_id",
      "new_registration_id",
      "migrated_at"
    )
    VALUES (
      'map_' || rec."id",
      rec."id",
      rec."id",
      v_new_code,
      NOW()
    )
    ON CONFLICT ("student_id") DO NOTHING;

    v_seq := v_seq + 1;
  END LOOP;

  UPDATE "RegistrationIdSequence"
  SET "next_number" = GREATEST("next_number", v_seq),
      "updated_at" = NOW()
  WHERE "id" = 'default';
END $$;
