import { redirect } from "next/navigation";
import { StudentDashboardClient } from "@/components/student/StudentDashboardClient";
import {
  getStudentAuthContext,
  sanitizeStudentRecord,
  serializePaymentForPortal,
} from "@/lib/student-auth";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    redirect("/student/login");
  }

  return (
    <StudentDashboardClient
      initialPortalStatus={ctx.portalStatus}
      initialStudent={sanitizeStudentRecord(ctx.student)}
      initialLatestPayment={
        ctx.latestPayment ? serializePaymentForPortal(ctx.latestPayment) : null
      }
    />
  );
}
