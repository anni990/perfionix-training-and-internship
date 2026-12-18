-- Dynamic Training Modules & Assignment Document Attachments (Non-destructive)

CREATE TABLE IF NOT EXISTS "TrainingModule" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "details" TEXT NOT NULL DEFAULT '',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TrainingModule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TrainingModule_name_key" ON "TrainingModule"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "TrainingModule_name_lower_key" ON "TrainingModule"(LOWER(TRIM("name")));
CREATE INDEX IF NOT EXISTS "TrainingModule_sort_order_idx" ON "TrainingModule"("sort_order");

-- Seed default training modules idempotently
INSERT INTO "TrainingModule" ("id", "name", "description", "details", "sort_order", "created_at", "updated_at")
VALUES
  ('mod_python_foundations', 'Python & Foundations', 'Core Python programming, NumPy, Pandas, and data manipulation essentials.', 'Covers clean Python syntax, vectorization, tabular data wrangling, and exploratory analysis.', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mod_machine_learning', 'Machine Learning (ML)', 'Supervised and unsupervised learning pipelines, feature engineering, and model evaluation.', 'Scikit-learn workflows, cross-validation, regression, classification, and hyperparameter tuning.', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mod_deep_learning', 'Deep Learning (DL)', 'Neural networks, backpropagation, CNNs, and PyTorch model training workflows.', 'Optimization techniques, regularization, GPU training loops, and computer vision foundations.', 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mod_nlp', 'Natural Language Processing (NLP)', 'Text preprocessing, embeddings, attention mechanisms, and transformer models.', 'Tokenization, semantic search, sequence modeling, and text classification systems.', 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mod_generative_ai', 'Generative AI (Gen AI)', 'Large Language Models, prompt engineering, RAG architectures, and AI agent workflows.', 'Building grounded LLM applications with embeddings, vector retrieval, and evaluation.', 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mod_capstone_mlops', 'Capstone & MLOps', 'End-to-end production AI deployment, experiment tracking, APIs, and monitoring.', 'Containerization, CI/CD, inference APIs, and production capstone engineering.', 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

-- Extend Assignment cleanly without deleting existing assignments
ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "module_id" TEXT;
CREATE INDEX IF NOT EXISTS "Assignment_module_id_idx" ON "Assignment"("module_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Assignment_module_id_fkey'
  ) THEN
    ALTER TABLE "Assignment"
      ADD CONSTRAINT "Assignment_module_id_fkey"
      FOREIGN KEY ("module_id") REFERENCES "TrainingModule"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Backfill any non-default module names that might already exist on Assignment rows
INSERT INTO "TrainingModule" ("id", "name", "description", "details", "sort_order", "created_at", "updated_at")
SELECT
  'mod_backfill_' || substr(md5(TRIM(a."module_name")), 1, 16),
  TRIM(a."module_name"),
  '',
  '',
  100 + ROW_NUMBER() OVER (ORDER BY MIN(a."created_at")),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Assignment" a
WHERE TRIM(a."module_name") <> ''
  AND NOT EXISTS (
    SELECT 1 FROM "TrainingModule" tm WHERE LOWER(TRIM(tm."name")) = LOWER(TRIM(a."module_name"))
  )
GROUP BY TRIM(a."module_name")
ON CONFLICT DO NOTHING;

UPDATE "Assignment" a
SET "module_id" = tm."id"
FROM "TrainingModule" tm
WHERE a."module_id" IS NULL
  AND LOWER(TRIM(tm."name")) = LOWER(TRIM(a."module_name"));

-- Assignment Document Attachments
CREATE TABLE IF NOT EXISTS "AssignmentAttachment" (
  "id" TEXT NOT NULL,
  "assignment_id" TEXT,
  "display_name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "original_filename" TEXT NOT NULL,
  "file_extension" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "file_size_bytes" INTEGER NOT NULL,
  "storage_url" TEXT NOT NULL,
  "cloudinary_public_id" TEXT,
  "uploaded_by" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssignmentAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AssignmentAttachment_assignment_id_sort_order_idx" ON "AssignmentAttachment"("assignment_id", "sort_order");
CREATE INDEX IF NOT EXISTS "AssignmentAttachment_assignment_id_created_at_idx" ON "AssignmentAttachment"("assignment_id", "created_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'AssignmentAttachment_assignment_id_fkey'
  ) THEN
    ALTER TABLE "AssignmentAttachment"
      ADD CONSTRAINT "AssignmentAttachment_assignment_id_fkey"
      FOREIGN KEY ("assignment_id") REFERENCES "Assignment"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
