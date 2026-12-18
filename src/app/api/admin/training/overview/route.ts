import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  listDynamicTrainingModules,
  serializeAdminAssignment,
  serializeMeeting,
  sortMeetingsForAdmin,
} from "@/lib/training-modules";
import {
  getMaxAssignmentDocBytes,
  getMaxAssignmentDocMb,
} from "@/lib/validation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const cycleIdParam = request.nextUrl.searchParams.get("cycleId")?.trim() || null;

    const hasStudentRegistrationIdField = Boolean(
      (
        Prisma as unknown as {
          StudentScalarFieldEnum?: Record<string, string>;
        }
      ).StudentScalarFieldEnum?.registration_id
    );
    const hasResolvedByField = Boolean(
      (
        Prisma as unknown as {
          MentorDoubtScalarFieldEnum?: Record<string, string>;
        }
      ).MentorDoubtScalarFieldEnum?.resolved_by
    );

    const [cycles, modules, assignments, submissions, doubts, meetings] =
      await Promise.all([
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
        listDynamicTrainingModules(),
        prisma.assignment.findMany({
          where: {
            is_archived: false,
            ...(cycleIdParam ? { cycle_id: cycleIdParam } : {}),
          },
          include: {
            cycle: { select: { id: true, name: true, cycle_number: true } },
            submissions: { select: { id: true, status: true } },
            attachments: {
              orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
            },
          },
          orderBy: [{ published_at: "asc" }, { id: "asc" }],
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
              ...(hasStudentRegistrationIdField ? { registration_id: true } : {}),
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
              ...(hasStudentRegistrationIdField ? { registration_id: true } : {}),
              student_name: true,
              email: true,
              cycle_id: true,
              cycle: { select: { name: true } },
            },
          },
          cycle: { select: { id: true, name: true } },
          assignment: { select: { id: true, title: true } },
          replies: { orderBy: { created_at: "asc" } },
        },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
      }),
      prisma.trainingMeeting.findMany({
        where: cycleIdParam ? { cycle_id: cycleIdParam } : undefined,
        include: {
          cycle: { select: { id: true, name: true, cycle_number: true } },
          module: { select: { id: true, name: true } },
        },
        orderBy: { starts_at: "asc" },
      }),
    ]);

    const studentRegistrationIdMap = new Map<string, string | null>();
    if (
      !hasStudentRegistrationIdField &&
      (submissions.length > 0 || doubts.length > 0)
    ) {
      const rawRegIds = await prisma.$queryRaw<
        Array<{ id: string; registration_id: string | null }>
      >`SELECT "id", "registration_id" FROM "Student"`;
      for (const row of rawRegIds) {
        studentRegistrationIdMap.set(row.id, row.registration_id ?? null);
      }
    }

    const resolvedByMap = new Map<string, string | null>();
    if (!hasResolvedByField && doubts.some((d) => d.status === "RESOLVED")) {
      const rawResolved = await prisma.$queryRaw<
        Array<{ id: string; resolved_by: string | null }>
      >`SELECT "id", "resolved_by" FROM "MentorDoubt" WHERE "status" = 'RESOLVED'`;
      for (const row of rawResolved) {
        resolvedByMap.set(row.id, row.resolved_by ?? null);
      }
    }

    return NextResponse.json(
      {
        cycles,
        modules,
        maxAttachmentSizeMb: getMaxAssignmentDocMb(),
        maxAttachmentSizeBytes: getMaxAssignmentDocBytes(),
        assignments: assignments.map((a) => serializeAdminAssignment(a)),
        submissions: submissions.map((s) => ({
        id: s.id,
        assignment_id: s.assignment_id,
        assignment_title: s.assignment.title,
        module_name: s.assignment.module_name,
        max_marks: s.assignment.max_marks,
        cycle_name: s.assignment.cycle?.name ?? "All Batches (Global)",
        student_id: s.student.id,
        student_registration_id:
          (s.student as { registration_id?: string | null }).registration_id ??
          studentRegistrationIdMap.get(s.student.id) ??
          null,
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
        enrollment_id:
          (d.student as { registration_id?: string | null }).registration_id ??
          studentRegistrationIdMap.get(d.student.id) ??
          d.student.id,
        student_name: d.student.student_name,
        student_email: d.student.email,
        cycle_id: d.cycle_id ?? d.student.cycle_id,
        cycle_name: d.cycle?.name ?? d.student.cycle?.name ?? "Unassigned",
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
        resolved_by:
          (d as { resolved_by?: string | null }).resolved_by ??
          resolvedByMap.get(d.id) ??
          null,
        created_at: d.created_at.toISOString(),
        replies: d.replies.map((r) => ({
          id: r.id,
          author_role: r.author_role,
          author_name: r.author_name,
          message: r.message,
          created_at: r.created_at.toISOString(),
        })),
      })),
      meetings: sortMeetingsForAdmin(meetings.map((m) => serializeMeeting(m))),
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin training overview error:", error);
    return NextResponse.json(
      { error: "Unable to load training management data." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
