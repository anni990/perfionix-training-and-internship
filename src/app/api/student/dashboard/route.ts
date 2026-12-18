import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { isTasksComingSoonMode } from "@/lib/payment-gateway";
import { prisma } from "@/lib/prisma";
import {
  getStudentAuthContext,
  sanitizeStudentRecord,
  serializePaymentForPortal,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import {
  buildBatchVisibilityWhere,
} from "@/lib/student-portal";
import {
  listDynamicTrainingModules,
  serializeAttachment,
  serializeMeeting,
} from "@/lib/training-modules";
import { listStudentNotificationsSafe } from "@/lib/student-notifications";
import { isSubmissionLate } from "@/lib/submission-helpers";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  if (ctx.portalStatus !== "APPROVED") {
    return NextResponse.json(
      {
        error:
          "Training dashboard access is restricted until your payment verification is approved.",
        portalStatus: ctx.portalStatus,
      },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const tasksComingSoonMode = await isTasksComingSoonMode();

    const legacyFallbackCycle = !ctx.student.cycle_id
      ? await prisma.registrationCycle.findFirst({
          where: { cycle_number: 1 },
          select: { id: true },
        })
      : null;

    const batchScopeWhere = buildBatchVisibilityWhere(
      ctx.student.cycle_id,
      legacyFallbackCycle?.id ?? null
    );

    const [modules, assignments, submissions, doubts, meetings, notificationState] =
      await Promise.all([
        listDynamicTrainingModules(),
        tasksComingSoonMode
          ? Promise.resolve([])
          : prisma.assignment.findMany({
              where: {
                is_published: true,
                is_archived: false,
                ...batchScopeWhere,
              },
              include: {
                attachments: {
                  orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
                },
              },
              orderBy: [{ published_at: "asc" }, { id: "asc" }],
            }),
        tasksComingSoonMode
          ? Promise.resolve([])
          : prisma.assignmentSubmission.findMany({
              where: { student_id: ctx.student.id },
              include: {
                assignment: {
                  select: {
                    id: true,
                    title: true,
                    description: true,
                    module_name: true,
                    deadline: true,
                    max_marks: true,
                    attachments: {
                      orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
                    },
                  },
                },
              },
              orderBy: [{ submitted_at: "desc" }, { updated_at: "desc" }],
            }),
        tasksComingSoonMode
          ? Promise.resolve([])
          : prisma.mentorDoubt.findMany({
              where: { student_id: ctx.student.id },
              include: {
                assignment: {
                  select: { id: true, title: true, module_name: true },
                },
                replies: {
                  orderBy: { created_at: "asc" },
                },
              },
              orderBy: { created_at: "desc" },
            }),
      prisma.trainingMeeting.findMany({
        where: {
          is_active: true,
          is_cancelled: false,
          ...batchScopeWhere,
        },
        include: {
          cycle: { select: { name: true } },
          module: { select: { id: true, name: true } },
        },
        orderBy: { starts_at: "asc" },
      }),
      listStudentNotificationsSafe(ctx.student.id, 40),
    ]);

    const submissionByAssignment = new Map(
      submissions.map((s) => [s.assignment_id, s])
    );

    const assignmentItems = assignments.map((a) => {
      const sub = submissionByAssignment.get(a.id) ?? null;
      return {
        id: a.id,
        title: a.title,
        description: a.description,
        module_name: a.module_name,
        published_at: a.published_at.toISOString(),
        deadline: a.deadline?.toISOString() ?? null,
        max_marks: a.max_marks,
        attachments: a.attachments.map(serializeAttachment),
        submission: sub
          ? {
              id: sub.id,
              github_url: sub.github_url,
              branch_name: sub.branch_name,
              note: sub.note,
              status: sub.status,
              marks: sub.marks,
              feedback: sub.feedback,
              graded_by: sub.graded_by,
              submitted_at: sub.submitted_at.toISOString(),
              updated_at: sub.updated_at.toISOString(),
              graded_at: sub.graded_at?.toISOString() ?? null,
            }
          : null,
      };
    });

    const totalAssignments = assignmentItems.length;
    const completedAssignments = assignmentItems.filter(
      (a) => a.submission !== null
    ).length;
    const pendingAssignments = totalAssignments - completedAssignments;

    const now = new Date();
    const upcomingDeadlines = assignmentItems.filter(
      (a) =>
        a.deadline &&
        new Date(a.deadline) > now &&
        (!a.submission || a.submission.status === "NEEDS_REVISION")
    );

    const gradedScores = assignmentItems
      .map((a) =>
        a.submission?.status === "GRADED" && a.submission.marks !== null
          ? { marks: a.submission.marks, maxMarks: a.max_marks }
          : null
      )
      .filter((x): x is { marks: number; maxMarks: number } => x !== null);

    const averagePercentage =
      gradedScores.length > 0
        ? Math.round(
            (gradedScores.reduce(
              (acc, cur) =>
                acc + (cur.maxMarks > 0 ? (cur.marks / cur.maxMarks) * 100 : 0),
              0
            ) /
              gradedScores.length) *
              10
          ) / 10
        : null;

    const hasResolvedByField = Boolean(
      (
        Prisma as unknown as {
          MentorDoubtScalarFieldEnum?: Record<string, string>;
        }
      ).MentorDoubtScalarFieldEnum?.resolved_by
    );
    const resolvedByMap = new Map<string, string | null>();
    if (!hasResolvedByField && doubts.some((d) => d.status === "RESOLVED")) {
      const rawResolved = await prisma.$queryRaw<
        Array<{ id: string; resolved_by: string | null }>
      >`
        SELECT "id", "resolved_by"
        FROM "MentorDoubt"
        WHERE "student_id" = ${ctx.student.id} AND "status" = 'RESOLVED'
      `;
      for (const row of rawResolved) {
        resolvedByMap.set(row.id, row.resolved_by ?? null);
      }
    }

    const serializedDoubts = doubts.map((d) => ({
      id: d.id,
      title: d.title,
      module_name: d.module_name,
      assignment_id: d.assignment_id,
      assignment_title: d.assignment?.title ?? null,
      description: d.description,
      has_screenshot: Boolean(d.screenshot_url),
      screenshot_api_url: d.screenshot_url
        ? `/api/student/doubts/${d.id}/image`
        : null,
      status: d.status,
      resolved_at: d.resolved_at?.toISOString() ?? null,
      resolved_by:
        (d as { resolved_by?: string | null }).resolved_by ??
        resolvedByMap.get(d.id) ??
        null,
      created_at: d.created_at.toISOString(),
      updated_at: d.updated_at.toISOString(),
      replies: d.replies.map((r) => ({
        id: r.id,
        author_role: r.author_role,
        author_name: r.author_name,
        message: r.message,
        created_at: r.created_at.toISOString(),
      })),
    }));

    const resolvedDoubtsCount = serializedDoubts.filter(
      (d) => d.status === "RESOLVED"
    ).length;
    const pendingDoubtsCount = serializedDoubts.length - resolvedDoubtsCount;

    const serializedMeetings = meetings.map((m) => serializeMeeting(m, now));

    const nextMeeting =
      serializedMeetings.find(
        (m) => m.status === "IN_PROGRESS" || m.status === "UPCOMING"
      ) ?? null;

    const activityItems: Array<{
      id: string;
      type: "VERIFIED" | "SUBMISSION" | "GRADED" | "DOUBT" | "REPLY";
      title: string;
      subtitle: string;
      timestamp: string;
    }> = [];

    if (ctx.latestPayment?.approved_at) {
      activityItems.push({
        id: `verified-${ctx.latestPayment.id}`,
        type: "VERIFIED",
        title: "Enrollment & Payment Approved",
        subtitle: "Full AI/ML Training Dashboard unlocked by Perfionix AI Admin.",
        timestamp: ctx.latestPayment.approved_at.toISOString(),
      });
    }

    for (const a of assignmentItems) {
      if (a.submission) {
        activityItems.push({
          id: `sub-${a.submission.id}`,
          type: "SUBMISSION",
          title: `Submitted GitHub repo for "${a.title}"`,
          subtitle: a.submission.github_url,
          timestamp: a.submission.updated_at,
        });
        if (a.submission.graded_at) {
          activityItems.push({
            id: `graded-${a.submission.id}`,
            type: "GRADED",
            title: `Assignment graded: "${a.title}" (${a.submission.marks ?? 0}/${a.max_marks})`,
            subtitle: a.submission.feedback || "Reviewed by mentor",
            timestamp: a.submission.graded_at,
          });
        }
      }
    }

    for (const d of serializedDoubts) {
      activityItems.push({
        id: `doubt-${d.id}`,
        type: "DOUBT",
        title: `Doubt submitted: "${d.title}"`,
        subtitle: d.module_name || d.assignment_title || "AI/ML Module",
        timestamp: d.created_at,
      });
      for (const reply of d.replies) {
        activityItems.push({
          id: `reply-${reply.id}`,
          type: "REPLY",
          title: `Mentor replied on "${d.title}"`,
          subtitle: reply.message,
          timestamp: reply.created_at,
        });
      }
      if (d.status === "RESOLVED" && d.resolved_at) {
        activityItems.push({
          id: `doubt-resolved-${d.id}`,
          type: "VERIFIED",
          title: `Doubt resolved: "${d.title}"`,
          subtitle: d.resolved_by
            ? `Resolved by ${d.resolved_by}`
            : "Marked as resolved by mentor team",
          timestamp: d.resolved_at,
        });
      }
    }

    const dedupedActivityMap = new Map<string, (typeof activityItems)[number]>();
    for (const item of activityItems) {
      dedupedActivityMap.set(item.id, item);
    }
    const sortedActivities = Array.from(dedupedActivityMap.values()).sort(
      (a, b) => {
        const diff =
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      }
    );

    return NextResponse.json({
      tasksComingSoonMode,
      student: sanitizeStudentRecord(ctx.student),
      latestPayment: ctx.latestPayment
        ? serializePaymentForPortal(ctx.latestPayment)
        : null,
      summary: {
        totalAssignments,
        completedAssignments,
        pendingAssignments,
        progressPercentage:
          totalAssignments > 0
            ? Math.round((completedAssignments / totalAssignments) * 100)
            : 0,
        upcomingDeadlinesCount: upcomingDeadlines.length,
        resolvedDoubtsCount,
        pendingDoubtsCount,
        averagePercentage,
      },
      assignments: assignmentItems,
      submissions: submissions.map((s) => ({
        id: s.id,
        assignment_id: s.assignment_id,
        assignment_title: s.assignment.title,
        assignment_description: s.assignment.description,
        module_name: s.assignment.module_name,
        max_marks: s.assignment.max_marks,
        deadline: s.assignment.deadline?.toISOString() ?? null,
        attachments: s.assignment.attachments.map(serializeAttachment),
        github_url: s.github_url,
        branch_name: s.branch_name,
        note: s.note,
        status: s.status,
        marks: s.marks,
        feedback: s.feedback,
        graded_by: s.graded_by,
        is_late: isSubmissionLate(s.submitted_at, s.assignment.deadline),
        submitted_at: s.submitted_at.toISOString(),
        updated_at: s.updated_at.toISOString(),
        graded_at: s.graded_at?.toISOString() ?? null,
      })),
      modules,
      doubts: serializedDoubts,
      meetings: serializedMeetings,
      nextMeeting,
      notifications: notificationState.notifications,
      unreadNotificationsCount: notificationState.unreadCount,
      recentActivity: sortedActivities,
    },
    { headers: NO_STORE_CACHE_HEADERS }
  );
  } catch (error) {
    console.error("Student dashboard load error:", error);
    return NextResponse.json(
      { error: "Unable to load student dashboard data." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
