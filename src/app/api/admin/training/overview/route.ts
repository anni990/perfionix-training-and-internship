import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  formatIstDateLabel,
  formatTimeDisplayIst,
} from "@/lib/student-portal";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const cycleIdParam = request.nextUrl.searchParams.get("cycleId")?.trim() || null;

    const [cycles, assignments, submissions, doubts, meetings] = await Promise.all([
      prisma.registrationCycle.findMany({
        orderBy: { cycle_number: "desc" },
        select: {
          id: true,
          cycle_number: true,
          name: true,
          max_limit: true,
          is_open: true,
        },
      }),
      prisma.assignment.findMany({
        where: cycleIdParam ? { cycle_id: cycleIdParam } : undefined,
        include: {
          cycle: { select: { id: true, name: true, cycle_number: true } },
          submissions: { select: { id: true, status: true } },
        },
        orderBy: [{ created_at: "desc" }],
      }),
      prisma.assignmentSubmission.findMany({
        where: cycleIdParam
          ? { assignment: { cycle_id: cycleIdParam } }
          : undefined,
        include: {
          assignment: {
            select: {
              id: true,
              title: true,
              module_name: true,
              max_marks: true,
              cycle_id: true,
              cycle: { select: { name: true } },
            },
          },
          student: {
            select: {
              id: true,
              student_name: true,
              email: true,
              cycle_id: true,
            },
          },
        },
        orderBy: [{ status: "asc" }, { submitted_at: "desc" }],
      }),
      prisma.mentorDoubt.findMany({
        where: cycleIdParam ? { cycle_id: cycleIdParam } : undefined,
        include: {
          student: {
            select: {
              id: true,
              student_name: true,
              email: true,
              cycle_id: true,
            },
          },
          cycle: { select: { id: true, name: true } },
          assignment: { select: { id: true, title: true } },
          replies: { orderBy: { created_at: "asc" } },
        },
        orderBy: [{ status: "asc" }, { created_at: "desc" }],
      }),
      prisma.trainingMeeting.findMany({
        where: cycleIdParam ? { cycle_id: cycleIdParam } : undefined,
        include: {
          cycle: { select: { id: true, name: true, cycle_number: true } },
        },
        orderBy: { starts_at: "asc" },
      }),
    ]);

    return NextResponse.json({
      cycles,
      assignments: assignments.map((a) => ({
        id: a.id,
        cycle_id: a.cycle_id,
        cycle_name: a.cycle?.name ?? "All Batches (Global)",
        title: a.title,
        description: a.description,
        module_name: a.module_name,
        published_at: a.published_at.toISOString(),
        deadline: a.deadline?.toISOString() ?? null,
        max_marks: a.max_marks,
        is_published: a.is_published,
        total_submissions: a.submissions.length,
        pending_review_count: a.submissions.filter(
          (s) => s.status === "PENDING_REVIEW"
        ).length,
        graded_count: a.submissions.filter((s) => s.status === "GRADED").length,
      })),
      submissions: submissions.map((s) => ({
        id: s.id,
        assignment_id: s.assignment_id,
        assignment_title: s.assignment.title,
        module_name: s.assignment.module_name,
        max_marks: s.assignment.max_marks,
        cycle_name: s.assignment.cycle?.name ?? "All Batches (Global)",
        student_id: s.student.id,
        student_name: s.student.student_name,
        student_email: s.student.email,
        github_url: s.github_url,
        branch_name: s.branch_name,
        note: s.note,
        status: s.status,
        marks: s.marks,
        feedback: s.feedback,
        graded_by: s.graded_by,
        submitted_at: s.submitted_at.toISOString(),
        graded_at: s.graded_at?.toISOString() ?? null,
      })),
      doubts: doubts.map((d) => ({
        id: d.id,
        student_id: d.student.id,
        student_name: d.student.student_name,
        student_email: d.student.email,
        cycle_id: d.cycle_id,
        cycle_name: d.cycle?.name ?? "Unassigned",
        module_name: d.module_name,
        assignment_title: d.assignment?.title ?? null,
        title: d.title,
        description: d.description,
        has_screenshot: Boolean(d.screenshot_url),
        screenshot_api_url: d.screenshot_url
          ? `/api/student/doubts/${d.id}/image`
          : null,
        status: d.status,
        resolved_at: d.resolved_at?.toISOString() ?? null,
        created_at: d.created_at.toISOString(),
        replies: d.replies.map((r) => ({
          id: r.id,
          author_role: r.author_role,
          author_name: r.author_name,
          message: r.message,
          created_at: r.created_at.toISOString(),
        })),
      })),
      meetings: meetings.map((m) => {
        const { dateLabel, dayName } = formatIstDateLabel(m.meeting_date_ist);
        return {
          id: m.id,
          cycle_id: m.cycle_id,
          cycle_name: m.cycle?.name ?? "All Batches (Global)",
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
          is_active: m.is_active,
        };
      }),
    });
  } catch (error) {
    console.error("Admin training overview error:", error);
    return NextResponse.json(
      { error: "Unable to load training management data." },
      { status: 500 }
    );
  }
}
