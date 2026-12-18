import { NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { prisma } from "@/lib/prisma";
import {
  getStudentAuthContext,
  sanitizeStudentRecord,
  serializePaymentForPortal,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  // Update session activity timestamp non-blockingly
  void prisma.studentSession
    .update({
      where: { id: ctx.sessionId },
      data: { last_used_at: new Date() },
    })
    .catch(() => {});

  return NextResponse.json(
    {
      portalStatus: ctx.portalStatus,
      student: sanitizeStudentRecord(ctx.student),
      latestPayment: ctx.latestPayment
        ? serializePaymentForPortal(ctx.latestPayment)
        : null,
    },
    { headers: NO_STORE_CACHE_HEADERS }
  );
}
