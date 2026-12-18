import type { Prisma, RegistrationCycle } from "@prisma/client";
import { getConfiguredProgramFeeInr } from "@/lib/cashfree";
import { formatDateToIstDisplay } from "@/lib/ist-time";
import { prisma } from "@/lib/prisma";
import { assignSequentialRegistrationIdTx } from "@/lib/registration-id";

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
  const [studentRes, checkoutRes] = await Promise.all([
    tx.student.updateMany({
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
    }),
    tx.pendingRegistrationCheckout.updateMany({
      where: {
        cycle_id: cycleId,
        materialized_student_id: null,
        seat_reserved_until: {
          not: null,
          lte: now,
        },
      },
      data: {
        seat_reserved_until: null,
      },
    }),
  ]);
  return studentRes.count + checkoutRes.count;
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
  excludeStudentId?: string,
  excludeCheckoutId?: string
): Promise<{
  confirmedCount: number;
  reservedCount: number;
  activeHoldCount: number;
  occupiedCount: number;
}> {
  const [studentRows, checkoutRows] = await Promise.all([
    tx.$queryRaw<
      Array<{
        confirmed_count: number;
        reserved_count: number;
        active_hold_count: number;
      }>
    >`
      SELECT
        COALESCE(
          COUNT(*) FILTER (
            WHERE s.registration_status::text = 'Confirmed'
              OR (
                s.registration_status::text <> 'Failed'
                AND EXISTS (
                  SELECT 1 FROM "Payment" p
                  WHERE p.student_id = s.id
                    AND p.verification_status::text = 'APPROVED'
                )
              )
          ),
          0
        )::int AS confirmed_count,
        COALESCE(
          COUNT(*) FILTER (
            WHERE s.registration_status::text = 'Pending'
              AND NOT EXISTS (
                SELECT 1 FROM "Payment" p
                WHERE p.student_id = s.id
                  AND p.verification_status::text = 'APPROVED'
              )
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
        )::int AS reserved_count,
        COALESCE(
          COUNT(*) FILTER (
            WHERE s.registration_status::text = 'Pending'
              AND s.seat_reserved_until IS NOT NULL
              AND s.seat_reserved_until > ${now}
          ),
          0
        )::int AS active_hold_count
      FROM "Student" s
      WHERE s.cycle_id = ${cycleId}
        AND (${excludeStudentId ?? null}::text IS NULL OR s.id <> ${excludeStudentId ?? null})
    `,
    tx.$queryRaw<Array<{ checkout_reserved_count: number }>>`
      SELECT
        COALESCE(COUNT(*), 0)::int AS checkout_reserved_count
      FROM "PendingRegistrationCheckout" c
      WHERE c.cycle_id = ${cycleId}
        AND c.materialized_student_id IS NULL
        AND c.status::text IN ('INITIATED', 'PROCESSING')
        AND c.seat_reserved_until IS NOT NULL
        AND c.seat_reserved_until > ${now}
        AND (${excludeCheckoutId ?? null}::text IS NULL OR c.id <> ${excludeCheckoutId ?? null})
    `,
  ]);

  const confirmedCount = Number(studentRows[0]?.confirmed_count ?? 0);
  const checkoutHolds = Number(checkoutRows[0]?.checkout_reserved_count ?? 0);
  const reservedCount = Number(studentRows[0]?.reserved_count ?? 0) + checkoutHolds;
  const activeHoldCount =
    Number(studentRows[0]?.active_hold_count ?? 0) + checkoutHolds;

  return {
    confirmedCount,
    reservedCount,
    activeHoldCount,
    occupiedCount: confirmedCount,
  };
}

async function isCashfreeGatewayActiveInTx(
  tx: Prisma.TransactionClient | typeof prisma
): Promise<boolean> {
  const row = await tx.paymentGatewaySettings.findUnique({
    where: { id: "default" },
    select: { activePaymentGateway: true },
  });
  return (row?.activePaymentGateway ?? "CASHFREE") === "CASHFREE";
}

export async function syncPendingCashfreeApprovalsInCycleTx(
  tx: Prisma.TransactionClient,
  cycleId: string,
  maxLimit: number,
  now: Date,
  cashfreeActive?: boolean
): Promise<number> {
  const isCashfree =
    typeof cashfreeActive === "boolean"
      ? cashfreeActive
      : await isCashfreeGatewayActiveInTx(tx);
  if (!isCashfree) {
    return 0;
  }

  const minFee = getConfiguredProgramFeeInr();
  const candidates = await tx.payment.findMany({
    where: {
      payment_channel: "CASHFREE",
      status: { in: ["Success", "SUCCESS"] },
      verification_status: "PENDING",
      is_test_payment: false,
      reconciliation_required: false,
      student: {
        registration_status: { not: "Failed" },
      },
    },
    include: {
      student: {
        select: {
          id: true,
          cycle_id: true,
          registration_status: true,
          seat_reserved_until: true,
        },
      },
    },
    orderBy: [{ completed_at: "asc" }, { created_at: "asc" }],
  });

  if (candidates.length === 0) return 0;

  let { confirmedCount } = await countOccupiedSeatsInCycle(tx, cycleId, now);
  let approvedCount = 0;

  for (const p of candidates) {
    if (p.is_test_payment) {
      // Never auto-confirm or allocate cohort seats for future ₹1 test transactions
      continue;
    }

    if (Number(p.amount) < minFee) continue;

    const belongsToActiveCycle = p.student.cycle_id === cycleId;

    if (
      belongsToActiveCycle &&
      p.student.registration_status !== "Confirmed" &&
      confirmedCount >= maxLimit
    ) {
      await tx.payment.update({
        where: { id: p.id },
        data: {
          reconciliation_required: true,
          reconciliation_note:
            "Paid Cashfree order exceeded available batch seats during DB synchronization. Review for reconciliation or refund.",
        },
      });
      if (p.student.seat_reserved_until) {
        await tx.student.update({
          where: { id: p.student_id },
          data: { seat_reserved_until: null },
        });
      }
      continue;
    }

    await tx.student.update({
      where: { id: p.student_id },
      data: {
        registration_status: "Confirmed",
        seat_reserved_until: null,
      },
    });
    await assignSequentialRegistrationIdTx(tx, p.student_id);

    await tx.payment.update({
      where: { id: p.id },
      data: {
        verification_status: "APPROVED",
        verified_by: "Cashfree Auto-Verified",
        verified_at: p.verified_at ?? now,
        approved_at: p.approved_at ?? p.completed_at ?? now,
        reconciliation_required: false,
        reconciliation_note: null,
      },
    });

    await tx.paymentVerificationLog.create({
      data: {
        payment_id: p.id,
        student_id: p.student_id,
        action: "APPROVED",
        previous_status: "PENDING",
        new_status: "APPROVED",
        admin_email: "Cashfree Auto-Verified",
        reason: "Automatically approved from paid Cashfree DB record.",
      },
    });

    // Supersede earlier abandoned Pending Cashfree retry attempts on the same student
    await tx.payment.updateMany({
      where: {
        student_id: p.student_id,
        id: { not: p.id },
        payment_channel: "CASHFREE",
        status: { in: ["Pending", "PENDING"] },
        verification_status: "PENDING",
      },
      data: {
        status: "Failed",
        failure_reason: "Superseded by completed payment.",
      },
    });

    if (belongsToActiveCycle && p.student.registration_status !== "Confirmed") {
      confirmedCount += 1;
    }
    approvedCount += 1;
  }

  return approvedCount;
}

export async function reconcileCycleStateTx(
  tx: Prisma.TransactionClient,
  now: Date = new Date(),
  cashfreeActive?: boolean
): Promise<CycleSnapshot> {
  let cycle = await ensureAndLockLatestCycle(tx);
  await releaseExpiredReservationsInCycle(tx, cycle.id, now);

  // Attach any pre-cycle legacy approved/confirmed students (cycle_id IS NULL) to Batch 01
  if (cycle.cycle_number === 1) {
    await tx.student.updateMany({
      where: {
        cycle_id: null,
        OR: [
          { registration_status: "Confirmed" },
          {
            registration_status: { not: "Failed" },
            payments: { some: { verification_status: "APPROVED" } },
          },
        ],
      },
      data: { cycle_id: cycle.id },
    });
  }

  await syncPendingCashfreeApprovalsInCycleTx(
    tx,
    cycle.id,
    cycle.max_limit,
    now,
    cashfreeActive
  );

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
      counts = {
        confirmedCount: 0,
        reservedCount: 0,
        activeHoldCount: 0,
        occupiedCount: 0,
      };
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

  const cashfreeActive = await isCashfreeGatewayActiveInTx(prisma);

  const [
    counts,
    expiredStudents,
    expiredCheckouts,
    legacyNullApprovedCount,
    pendingCashfreeSyncCount,
  ] = await Promise.all([
    countOccupiedSeatsInCycle(prisma, latest.id, now),
    prisma.student.count({
      where: {
        cycle_id: latest.id,
        registration_status: "Pending",
        seat_reserved_until: { not: null, lte: now },
      },
    }),
    prisma.pendingRegistrationCheckout.count({
      where: {
        cycle_id: latest.id,
        materialized_student_id: null,
        seat_reserved_until: { not: null, lte: now },
      },
    }),
    latest.cycle_number === 1
      ? prisma.student.count({
          where: {
            cycle_id: null,
            OR: [
              { registration_status: "Confirmed" },
              {
                registration_status: { not: "Failed" },
                payments: { some: { verification_status: "APPROVED" } },
              },
            ],
          },
        })
      : Promise.resolve(0),
    cashfreeActive
      ? prisma.payment.count({
          where: {
            payment_channel: "CASHFREE",
            status: { in: ["Success", "SUCCESS"] },
            verification_status: "PENDING",
            is_test_payment: false,
            reconciliation_required: false,
            student: {
              registration_status: { not: "Failed" },
            },
          },
        })
      : Promise.resolve(0),
  ]);
  const expiredCount = expiredStudents + expiredCheckouts;

  const needsReopenOrRollover =
    latest.next_open_at !== null && now.getTime() >= latest.next_open_at.getTime();
  const expectedIsOpen =
    !latest.manually_closed && counts.occupiedCount < latest.max_limit;

  // Avoid acquiring FOR UPDATE locks on read-only polls unless state reconciliation is needed
  if (
    expiredCount > 0 ||
    legacyNullApprovedCount > 0 ||
    pendingCashfreeSyncCount > 0 ||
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
