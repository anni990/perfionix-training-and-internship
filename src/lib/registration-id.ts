import type { Prisma } from "@prisma/client";

export function formatSequentialRegistrationId(seqNum: number): string {
  const safeNum = Math.max(1, Math.floor(seqNum));
  return `PERFIONIX${String(safeNum).padStart(3, "0")}`;
}

/**
 * Atomically assigns a unique sequential registration ID (e.g. PERFIONIX001)
 * to a student inside an existing database transaction when registration & payment
 * approval are finalized. Never reuses previously issued sequence numbers.
 */
export async function assignSequentialRegistrationIdTx(
  tx: Prisma.TransactionClient,
  studentId: string
): Promise<string> {
  const existing = await tx.student.findUnique({
    where: { id: studentId },
    select: { id: true, registration_id: true },
  });

  if (!existing) {
    throw new Error(`Student ${studentId} not found when assigning registration ID.`);
  }

  if (existing.registration_id) {
    return existing.registration_id;
  }

  await tx.$executeRaw`
    INSERT INTO "RegistrationIdSequence" ("id", "next_number", "updated_at")
    VALUES ('default', 1, NOW())
    ON CONFLICT ("id") DO NOTHING
  `;

  // Row-level lock guarantees zero duplicate IDs under concurrent approvals
  const rows = await tx.$queryRaw<Array<{ next_number: number }>>`
    SELECT "next_number"
    FROM "RegistrationIdSequence"
    WHERE "id" = 'default'
    FOR UPDATE
  `;

  const maxRows = await tx.$queryRaw<Array<{ max_seq: number }>>`
    SELECT COALESCE(
      MAX(
        CASE
          WHEN "registration_id" ~ '^PERFIONIX[0-9]+$'
            THEN SUBSTRING("registration_id" FROM '^PERFIONIX([0-9]+)$')::INTEGER
          ELSE 0
        END
      ),
      0
    )::INTEGER AS "max_seq"
    FROM "Student"
  `;

  const currentNext = Number(rows[0]?.next_number ?? 1);
  const maxExisting = Number(maxRows[0]?.max_seq ?? 0);
  const assignedNumber = Math.max(currentNext, maxExisting + 1);
  const nextNumberAfter = assignedNumber + 1;
  const registrationCode = formatSequentialRegistrationId(assignedNumber);

  await tx.student.update({
    where: { id: studentId },
    data: { registration_id: registrationCode },
  });

  await tx.$executeRaw`
    UPDATE "RegistrationIdSequence"
    SET "next_number" = ${nextNumberAfter}, "updated_at" = NOW()
    WHERE "id" = 'default'
  `;

  await tx.studentRegistrationIdMapping
    .upsert({
      where: { student_id: studentId },
      update: {},
      create: {
        student_id: studentId,
        old_registration_id: studentId,
        new_registration_id: registrationCode,
      },
    })
    .catch(() => {});

  return registrationCode;
}
