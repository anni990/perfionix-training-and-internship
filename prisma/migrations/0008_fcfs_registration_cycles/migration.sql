-- Create registration cycle table for FCFS seat management without altering existing student rows
CREATE TABLE "RegistrationCycle" (
    "id" TEXT NOT NULL,
    "cycle_number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "max_limit" INTEGER NOT NULL DEFAULT 10,
    "is_open" BOOLEAN NOT NULL DEFAULT true,
    "manually_closed" BOOLEAN NOT NULL DEFAULT false,
    "next_open_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegistrationCycle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RegistrationCycle_cycle_number_key" ON "RegistrationCycle"("cycle_number");
CREATE INDEX "RegistrationCycle_is_open_idx" ON "RegistrationCycle"("is_open");
CREATE INDEX "RegistrationCycle_cycle_number_idx" ON "RegistrationCycle"("cycle_number");

ALTER TABLE "Student"
ADD COLUMN "cycle_id" TEXT,
ADD COLUMN "seat_reserved_until" TIMESTAMP(3);

CREATE INDEX "Student_cycle_id_idx" ON "Student"("cycle_id");
CREATE INDEX "Student_cycle_id_registration_status_seat_reserved_until_idx" ON "Student"("cycle_id", "registration_status", "seat_reserved_until");

ALTER TABLE "Student"
ADD CONSTRAINT "Student_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "RegistrationCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
