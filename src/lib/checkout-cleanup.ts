import { fetchCashfreeOrder } from "@/lib/cashfree";
import { deleteResume } from "@/lib/cloudinary";
import { verifyOrderWithCashfree } from "@/lib/payment-reconcile";
import { prisma } from "@/lib/prisma";

/**
 * Checks unmaterialized Cashfree checkout orders matching a contact before starting
 * a fresh registration or retry, so successful payments whose browser disconnected
 * are recovered automatically without charging the student twice.
 */
export async function recoverPaidCheckoutForContact(input: {
  email?: string | null;
  mobile?: string | null;
  linkedin_url?: string | null;
  github_url?: string | null;
}) {
  const orConditions = [
    input.email ? { email: input.email } : null,
    input.mobile ? { mobile: input.mobile } : null,
    input.linkedin_url ? { linkedin_url: input.linkedin_url } : null,
    input.github_url ? { github_url: input.github_url } : null,
  ].filter((c): c is NonNullable<typeof c> => c !== null);

  if (orConditions.length === 0) return null;

  const recentDrafts = await prisma.pendingRegistrationCheckout.findMany({
    where: {
      materialized_student_id: null,
      OR: orConditions,
    },
    include: {
      orders: {
        orderBy: { created_at: "desc" },
        take: 3,
      },
    },
    orderBy: { created_at: "desc" },
    take: 3,
  });

  for (const draft of recentDrafts) {
    for (const order of draft.orders) {
      try {
        const cfOrder = await fetchCashfreeOrder(order.cashfree_order_id);
        if (cfOrder.order_status?.toUpperCase() === "PAID") {
          const verified = await verifyOrderWithCashfree(order.cashfree_order_id);
          if (verified.found && verified.materialized) {
            return verified;
          }
        }
      } catch {
        // Ignore transient gateway lookup failures during pre-check
      }
    }
  }

  return null;
}

/**
 * Opportunistically removes expired, unpaid temporary checkout drafts and cleans up
 * any unused Cloudinary resume files after verifying no order actually succeeded.
 */
export async function cleanupExpiredCheckouts(limit = 5): Promise<number> {
  const now = new Date();
  const expiredDrafts = await prisma.pendingRegistrationCheckout.findMany({
    where: {
      materialized_student_id: null,
      expires_at: { lte: now },
    },
    include: {
      orders: {
        orderBy: { created_at: "desc" },
        take: 2,
      },
    },
    orderBy: { expires_at: "asc" },
    take: limit,
  });

  let cleanedCount = 0;

  for (const draft of expiredDrafts) {
    let recovered = false;

    for (const order of draft.orders) {
      if (order.status === "Pending") {
        try {
          const cfOrder = await fetchCashfreeOrder(order.cashfree_order_id);
          if (cfOrder.order_status?.toUpperCase() === "PAID") {
            const verified = await verifyOrderWithCashfree(order.cashfree_order_id);
            if (verified.found && verified.materialized) {
              recovered = true;
              break;
            }
          }
        } catch {
          // Do not delete an unverified Pending order if Cashfree cannot be reached right now
          recovered = true;
          break;
        }
      }
    }

    if (recovered) continue;

    await prisma.pendingRegistrationCheckout
      .delete({ where: { id: draft.id } })
      .catch(() => {});

    const resumeInUseByStudent = await prisma.student.findFirst({
      where: { resume_url: draft.resume_url },
      select: { id: true },
    });
    const resumeInUseByDraft = await prisma.pendingRegistrationCheckout.findFirst({
      where: { resume_url: draft.resume_url },
      select: { id: true },
    });

    if (!resumeInUseByStudent && !resumeInUseByDraft) {
      await deleteResume(draft.resume_url);
    }

    cleanedCount += 1;
  }

  return cleanedCount;
}
