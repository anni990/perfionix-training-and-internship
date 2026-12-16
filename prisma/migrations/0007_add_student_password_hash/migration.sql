-- Add nullable student password hash without deleting or modifying existing rows
ALTER TABLE "Student" ADD COLUMN "password_hash" TEXT;
