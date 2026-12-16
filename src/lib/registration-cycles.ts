import type { Prisma, RegistrationCycle } from "@prisma/client";
import { formatDateToIstDisplay } from "@/lib/ist-time";
import { prisma } from "@/lib/prisma";

export const DEFAULT_MAX_REGISTRATION_LIMIT = 10;
export const SEAT_RESERVATION_TTL_MINUTES = 10;

export interface PublicRegistrationStatus {
  cycleId: string;
  cycleNumber: number;
  cycleName: string;
  maxLimit: number;
  registeredCount: number;
  confirmedCount: number;
  reservedCount: number;
  availableSeats: number;
  isOpen: boolean;
  manuallyClosed: boolean;
  isFull: boolean;
  nextOpenAt: string | null;
  nextOpenAtIst: string | null;
  lowSeatWarning: boolean;
}

export interface CycleSnapshot {
  cycle: RegistrationCycle;
  confirmedCount: number;
  reservedCount: number;
  occupiedCount: number;
  availableSeats: number;
}

export function runCycleTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(fn, {
    maxWait: 15000,
    timeout: 25000,
  });
}

export async function releaseExpiredReservationsInCycle(
  tx: Prisma.TransactionClient,
  cycleId: string,
  now: Date
): Promise<number> {
  const result = await tx.student.updateMany({
    where: {
      cycle_id: cycleId,
      registration_status: "Pending",
      seat_reserved_until: {
        not: null,
        lte: now,
      },
    },
    data: {
      seat_reserved_until: null,
    },
  });
  return result.count;
}

export async function ensureAndLockLatestCycle(
  tx: Prisma.TransactionClient
): Promise<RegistrationCycle> {
  let rows = await tx.$queryRaw<RegistrationCycle[]>`
    SELECT id, cycle_number, name, max_limit, is_open, manually_closed, next_open_at, closed_at, created_at, updated_at
    FROM "RegistrationCycle"
    ORDER BY "cycle_number" DESC
    LIMIT 1
    FOR UPDATE
  `;

  if (rows.length === 0) {
    // Advisory transaction lock prevents simultaneous cold-start creation of Cycle 1
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(948271001)`;
    rows = await tx.$queryRaw<RegistrationCycle[]>`
      SELECT id, cycle_number, name, max_limit, is_open, manually_closed, next_open_at, closed_at, created_at, updated_at
      FROM "RegistrationCycle"
      ORDER BY "cycle_number" DESC
      LIMIT 1
      FOR UPDATE
    `;
    if (rows.length === 0) {
      return tx.registrationCycle.create({
        data: {
          cycle_number: 1,
          name: "Batch 01",
          max_limit: DEFAULT_MAX_REGISTRATION_LIMIT,
          is_open: true,
          manually_closed: false,
        },
      });
    }
  }

  return rows[0];
}

export async function countOccupiedSeatsInCycle(
  tx: Prisma.TransactionClient | typeof prisma,
  cycleId: string,
  now: Date,
  excludeStudentId?: string
): Promise<{
  confirmedCount: number;
  reservedCount: number;
  occupiedCount: number;
}> {
  const rows = await tx.$queryRaw<
    Array<{ confirmed_count: number; reserved_count: number }>
  >`
    SELECT
      COALESCE(COUNT(*) FILTER (WHERE s.registration_status::text = 'Confirmed'), 0)::int AS confirmed_count,
      COALESCE(
        COUNT(*) FILTER (
          WHERE s.registration_status::text = 'Pending'
            AND (
              (s.seat_reserved_until IS NOT NULL AND s.seat_reserved_until > ${now})
              OR EXISTS (
                SELECT 1 FROM "Payment" p
                WHERE p.student_id = s.id
                  AND (
                    (p.payment_channel::text = 'MANUAL_QR' AND p.status::text = 'PENDING_VERIFICATION')
                    OR (
                      p.payment_channel::text = 'CASHFREE'
                      AND p.status::text IN ('Success', 'SUCCESS')
                      AND p.verification_status::text = 'PENDING'
                      AND p.is_test_payment = false
                    )
                  )
              )
            )
        ),
        0
      )::int AS reserved_count
    FROM "Student" s
    WHERE s.cycle_id = ${cycleId}
      AND (${excludeStudentId ?? null}::text IS NULL OR s.id <> ${excludeStudentId ?? null})
  `;

  const confirmedCount = Number(rows[0]?.confirmed_count ?? 0);
  const reservedCount = Number(rows[0]?.reserved_count ?? 0);

  return {
    confirmedCount,
    reservedCount,
    occupiedCount: confirmedCount + reservedCount,
  };
}

export async function reconcileCycleStateTx(
  tx: Prisma.TransactionClient,
  now: Date = new Date()
): Promise<CycleSnapshot> {
  let cycle = await ensureAndLockLatestCycle(tx);
  await releaseExpiredReservationsInCycle(tx, cycle.id, now);

  let counts = await countOccupiedSeatsInCycle(tx, cycle.id, now);

  // Automatic reopening / cycle rollover once configured IST opening time arrives
  if (cycle.next_open_at && now.getTime() >= cycle.next_open_at.getTime()) {
    if (counts.occupiedCount >= cycle.max_limit) {
      await tx.registrationCycle.update({
        where: { id: cycle.id },
        data: {
          is_open: false,
          manually_closed: false,
          next_open_at: null,
          closed_at: cycle.closed_at ?? now,
        },
      });

      const nextCycleNumber = cycle.cycle_number + 1;
      cycle = await tx.registrationCycle.create({
        data: {
          cycle_number: nextCycleNumber,
          name: `Batch ${String(nextCycleNumber).padStart(2, "0")}`,
          max_limit: cycle.max_limit,
          is_open: true,
          manually_closed: false,
          next_open_at: null,
        },
      });
      counts = { confirmedCount: 0, reservedCount: 0, occupiedCount: 0 };
    } else {
      cycle = await tx.registrationCycle.update({
        where: { id: cycle.id },
        data: {
          is_open: true,
          manually_closed: false,
          next_open_at: null,
          closed_at: null,
        },
      });
    }
  } else {
    const shouldBeOpen =
      !cycle.manually_closed && counts.occupiedCount < cycle.max_limit;

    if (cycle.is_open !== shouldBeOpen) {
      cycle = await tx.registrationCycle.update({
        where: { id: cycle.id },
        data: {
          is_open: shouldBeOpen,
          closed_at: shouldBeOpen ? null : (cycle.closed_at ?? now),
        },
      });
    }
  }

  return {
    cycle,
    confirmedCount: counts.confirmedCount,
    reservedCount: counts.reservedCount,
    occupiedCount: counts.occupiedCount,
    availableSeats: Math.max(0, cycle.max_limit - counts.occupiedCount),
  };
}

export function buildPublicRegistrationStatus(
  snapshot: CycleSnapshot
): PublicRegistrationStatus {
  const { cycle, confirmedCount, reservedCount, occupiedCount, availableSeats } =
    snapshot;
  const isFull = availableSeats === 0;
  const isOpen = cycle.is_open && !cycle.manually_closed && !isFull;

  return {
    cycleId: cycle.id,
    cycleNumber: cycle.cycle_number,
    cycleName: cycle.name,
    maxLimit: cycle.max_limit,
    registeredCount: occupiedCount,
    confirmedCount,
    reservedCount,
    availableSeats,
    isOpen,
    manuallyClosed: cycle.manually_closed,
    isFull,
    nextOpenAt: cycle.next_open_at ? cycle.next_open_at.toISOString() : null,
    nextOpenAtIst: formatDateToIstDisplay(cycle.next_open_at),
    lowSeatWarning: isOpen && availableSeats > 0 && availableSeats <= 3,
  };
}

export async function getPublicRegistrationStatus(): Promise<PublicRegistrationStatus> {
  const now = new Date();
  const latest = await prisma.registrationCycle.findFirst({
    orderBy: { cycle_number: "desc" },
  });

  if (!latest) {
    const snapshot = await runCycleTransaction((tx) =>
      reconcileCycleStateTx(tx, now)
    );
    return buildPublicRegistrationStatus(snapshot);
  }

  const [counts, expiredCount] = await Promise.all([
    countOccupiedSeatsInCycle(prisma, latest.id, now),
    prisma.student.count({
      where: {
        cycle_id: latest.id,
        registration_status: "Pending",
        seat_reserved_until: { not: null, lte: now },
      },
    }),
  ]);

  const needsReopenOrRollover =
    latest.next_open_at !== null && now.getTime() >= latest.next_open_at.getTime();
  const expectedIsOpen =
    !latest.manually_closed && counts.occupiedCount < latest.max_limit;

  // Avoid acquiring FOR UPDATE locks on read-only polls unless state reconciliation is needed
  if (
    expiredCount > 0 ||
    needsReopenOrRollover ||
    latest.is_open !== expectedIsOpen
  ) {
    const snapshot = await runCycleTransaction((tx) =>
      reconcileCycleStateTx(tx, new Date())
    );
    return buildPublicRegistrationStatus(snapshot);
  }

  return buildPublicRegistrationStatus({
    cycle: latest,
    confirmedCount: counts.confirmedCount,
    reservedCount: counts.reservedCount,
    occupiedCount: counts.occupiedCount,
    availableSeats: Math.max(0, latest.max_limit - counts.occupiedCount),
  });
}

export function getReservationExpiryDate(now: Date = new Date()): Date {
  return new Date(now.getTime() + SEAT_RESERVATION_TTL_MINUTES * 60 * 1000);
}
