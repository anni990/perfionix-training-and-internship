import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

import { prisma } from "../src/lib/prisma";
import { isCashfreePaymentEnabled } from "../src/lib/cashfree";
import { verifyOrderWithCashfree } from "../src/lib/payment-reconcile";
import { cleanupExpiredCheckouts } from "../src/lib/checkout-cleanup";
import { deleteResume } from "../src/lib/cloudinary";
import {
  getPublicRegistrationStatus,
  reconcileCycleStateTx,
  runCycleTransaction,
} from "../src/lib/registration-cycles";

const PROTECTED_PAYMENT_STATUSES = new Set([
  "Success",
  "Verified",
  "VERIFIED",
  "PENDING_VERIFICATION",
]);

async function main() {
  const apply = process.argv.includes("--apply");

  console.log(
    apply
      ? "Running incomplete-registration reconciliation (--apply mode)..."
      : "Running incomplete-registration reconciliation (audit / dry-run mode)..."
  );

  const candidates = await prisma.student.findMany({
    where: {
      registration_status: { not: "Confirmed" },
    },
    include: {
      payments: true,
    },
    orderBy: { created_at: "asc" },
  });

  const genuinelyFailed: Array<{
    id: string;
    student_name: string;
    email: string;
    mobile: string;
    resume_url: string | null;
    cycle_id: string | null;
    reason: string;
  }> = [];

  for (const student of candidates) {
    const hasSuccessfulPayment = student.payments.some((p) =>
      p.status === "Success" || p.status === "Verified" || p.status === "VERIFIED"
    );

    if (hasSuccessfulPayment && student.registration_status === "Failed") {
      console.log(
        `[REPAIR] ${student.email} (${student.id}) has a successful payment while registration_status="Failed"${apply ? " -> resetting to Pending" : ""}.`
      );
      if (apply) {
        await runCycleTransaction(async (tx) => {
          await tx.student.update({
            where: { id: student.id },
            data: { registration_status: "Pending" },
          });
          if (student.cycle_id) {
            await reconcileCycleStateTx(tx);
          }
        });
      }
      continue;
    }

    // Never touch students with any confirmed, verified, or pending-verification QR payment
    const hasProtectedPayment = student.payments.some(
      (p) =>
        PROTECTED_PAYMENT_STATUSES.has(p.status) ||
        p.payment_channel === "MANUAL_QR"
    );
    if (hasProtectedPayment) continue;

    // Reconcile any Pending Cashfree orders directly against Cashfree before deciding
    let recoveredSuccess = false;
    for (const p of student.payments) {
      if (
        p.payment_channel === "CASHFREE" &&
        p.cashfree_order_id &&
        p.status === "Pending"
      ) {
        try {
          const verified = await verifyOrderWithCashfree(p.cashfree_order_id);
          if (
            verified.found &&
            "payment" in verified &&
            verified.payment.status === "Success"
          ) {
            recoveredSuccess = true;
            console.log(
              `[RECOVERED] Order ${p.cashfree_order_id} for ${student.email} was PAID on Cashfree and is now synced.`
            );
          }
        } catch (err) {
          console.warn(
            `[WARN] Could not verify Cashfree order ${p.cashfree_order_id} for ${student.email}:`,
            err instanceof Error ? err.message : err
          );
          recoveredSuccess = true; // Keep safe when Cashfree API is unreachable
        }
      }
    }

    if (recoveredSuccess) continue;

    // Re-read after Cashfree reconciliation
    const fresh = await prisma.student.findUnique({
      where: { id: student.id },
      include: { payments: true },
    });
    if (!fresh) continue;

    const nowProtected = fresh.payments.some(
      (p) =>
        PROTECTED_PAYMENT_STATUSES.has(p.status) ||
        p.payment_channel === "MANUAL_QR" ||
        p.status === "Pending"
    );
    if (nowProtected || fresh.registration_status === "Confirmed") continue;

    genuinelyFailed.push({
      id: fresh.id,
      student_name: fresh.student_name,
      email: fresh.email,
      mobile: fresh.mobile,
      resume_url: fresh.resume_url,
      cycle_id: fresh.cycle_id,
      reason:
        fresh.payments.length === 0
          ? "No payment record"
          : `All ${fresh.payments.length} Cashfree attempt(s) failed/cancelled`,
    });
  }

  console.log(
    `Scanned ${candidates.length} non-confirmed student record(s); found ${genuinelyFailed.length} genuinely incomplete/failed record(s).`
  );

  for (const item of genuinelyFailed) {
    console.log(
      ` - ${item.student_name} (${item.email} / ${item.mobile}) [${item.id}]: ${item.reason}`
    );
  }

  if (apply && genuinelyFailed.length > 0) {
    for (const item of genuinelyFailed) {
      await runCycleTransaction(async (tx) => {
        await tx.student.delete({ where: { id: item.id } });
        if (item.cycle_id) {
          await reconcileCycleStateTx(tx);
        }
      });

      const [otherStudent, otherDraft] = item.resume_url
        ? await Promise.all([
            prisma.student.count({ where: { resume_url: item.resume_url } }),
            prisma.pendingRegistrationCheckout.count({
              where: { resume_url: item.resume_url },
            }),
          ])
        : [1, 1];
      if (otherStudent === 0 && otherDraft === 0 && item.resume_url) {
        await deleteResume(item.resume_url).catch(() => {});
      }
      console.log(`[REMOVED] Released incomplete record ${item.email} (${item.id})`);
    }
  }

  if (apply) {
    if (isCashfreePaymentEnabled()) {
      await getPublicRegistrationStatus().catch(() => {});
    }

    const stalePendingPayments = await prisma.payment.findMany({
      where: {
        payment_channel: "CASHFREE",
        status: { in: ["Pending", "PENDING"] },
        cashfree_order_id: { not: null },
      },
      select: { id: true, cashfree_order_id: true, student_id: true },
    });

    for (const sp of stalePendingPayments) {
      if (!sp.cashfree_order_id) continue;
      await verifyOrderWithCashfree(sp.cashfree_order_id).catch(() => {});
    }

    const expiredCleaned = await cleanupExpiredCheckouts(50);
    console.log(`Expired unpaid temporary checkout drafts cleaned: ${expiredCleaned}`);
  }
}

main()
  .catch((err) => {
    console.error("Reconciliation error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
