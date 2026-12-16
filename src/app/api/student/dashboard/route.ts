import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getStudentAuthContext,
  sanitizeStudentRecord,
  serializePaymentForPortal,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import {
  buildBatchVisibilityWhere,
  formatIstDateLabel,
  formatTimeDisplayIst,
} from "@/lib/student-portal";

export const dynamic = "force-dynamic";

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
      { status: 403 }
    );
  }

  try {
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

    const [assignments, submissions, doubts, meetings] = await Promise.all([
      prisma.assignment.findMany({
        where: {
          is_published: true,
          ...batchScopeWhere,
        },
        orderBy: [{ deadline: "asc" }, { published_at: "desc" }],
      }),
      prisma.assignmentSubmission.findMany({
        where: { student_id: ctx.student.id },
        orderBy: { updated_at: "desc" },
      }),
      prisma.mentorDoubt.findMany({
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
          ...batchScopeWhere,
        },
        orderBy: { starts_at: "asc" },
      }),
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

    const serializedMeetings = meetings.map((m) => {
      const { dateLabel, dayName } = formatIstDateLabel(m.meeting_date_ist);
      return {
        id: m.id,
        title: m.title,
        topic: m.topic,
        meeting_date_ist: m.meeting_date_ist,
        date_label_ist: dateLabel,
        day_name_ist: dayName,
        start_time_ist: formatTimeDisplayIst(m.start_time_ist),
        end_time_ist: formatTimeDisplayIst(m.end_time_ist),
        starts_at: m.starts_at.toISOString(),
        ends_at: m.ends_at.toISOString(),
        meeting_link: m.meeting_link,
        instructor_name: m.instructor_name,
        is_upcoming: m.ends_at >= now,
      };
    });

    const nextMeeting =
      serializedMeetings.find((m) => m.is_upcoming) ?? null;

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
      const latestReply = d.replies[d.replies.length - 1];
      if (latestReply) {
        activityItems.push({
          id: `reply-${latestReply.id}`,
          type: "REPLY",
          title: `Mentor replied on "${d.title}"`,
          subtitle: latestReply.message,
          timestamp: latestReply.created_at,
        });
      }
    }

    activityItems.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return NextResponse.json({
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
      doubts: serializedDoubts,
      meetings: serializedMeetings,
      nextMeeting,
      recentActivity: activityItems.slice(0, 8),
    });
  } catch (error) {
    console.error("Student dashboard load error:", error);
    return NextResponse.json(
      { error: "Unable to load student dashboard data." },
      { status: 500 }
    );
  }
}
