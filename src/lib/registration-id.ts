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

  const seqRow = await tx.registrationIdSequence.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default", next_number: 1 },
  });

  const existingStudents = await tx.student.findMany({
    where: {
      registration_id: { startsWith: "PERFIONIX" },
    },
    select: { registration_id: true },
  });

  let maxExisting = 0;
  for (const s of existingStudents) {
    const m = /^PERFIONIX([0-9]+)$/.exec(s.registration_id ?? "");
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxExisting) {
        maxExisting = n;
      }
    }
  }

  const currentNext = Number(seqRow.next_number ?? 1);
  const assignedNumber = Math.max(currentNext, maxExisting + 1);
  const nextNumberAfter = assignedNumber + 1;
  const registrationCode = formatSequentialRegistrationId(assignedNumber);

  await tx.student.update({
    where: { id: studentId },
    data: { registration_id: registrationCode },
  });

  await tx.registrationIdSequence.update({
    where: { id: "default" },
    data: { next_number: nextNumberAfter },
  });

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
