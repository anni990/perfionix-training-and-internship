import { redirect } from "next/navigation";
import { StudentDashboardClient } from "@/components/student/StudentDashboardClient";
import { isTasksComingSoonMode } from "@/lib/payment-gateway";
import {
  getStudentAuthContext,
  sanitizeStudentRecord,
  serializePaymentForPortal,
} from "@/lib/student-auth";

export const dynamic = "force-dynamic";

const VALID_TABS = new Set([
  "overview",
  "tasks",
  "assignments",
  "github",
  "history",
  "doubts",
  "profile",
]);

const RESTRICTED_TASK_TABS = new Set([
  "assignments",
  "github",
  "history",
  "doubts",
]);

export default async function StudentDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const [ctx, tasksComingSoonMode, resolvedParams] = await Promise.all([
    getStudentAuthContext(),
    isTasksComingSoonMode(),
    searchParams ? searchParams : Promise.resolve({} as { tab?: string }),
  ]);

  if (!ctx) {
    redirect("/student/login");
  }

  const rawTab =
    typeof resolvedParams?.tab === "string"
      ? resolvedParams.tab.trim().toLowerCase()
      : "";

  if (tasksComingSoonMode && RESTRICTED_TASK_TABS.has(rawTab)) {
    redirect("/student/dashboard?tab=tasks");
  }

  const initialTab = VALID_TABS.has(rawTab)
    ? (rawTab as
        | "overview"
        | "tasks"
        | "assignments"
        | "github"
        | "history"
        | "doubts"
        | "profile")
    : "overview";

  return (
    <StudentDashboardClient
      initialPortalStatus={ctx.portalStatus}
      initialStudent={sanitizeStudentRecord(ctx.student)}
      initialLatestPayment={
        ctx.latestPayment ? serializePaymentForPortal(ctx.latestPayment) : null
      }
      initialTasksComingSoonMode={tasksComingSoonMode}
      initialTab={initialTab}
    />
  );
}
