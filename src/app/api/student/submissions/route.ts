import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { notifyAdminStudentSubmitted } from "@/lib/admin-notifications";
import { isTasksComingSoonMode } from "@/lib/payment-gateway";
import { prisma } from "@/lib/prisma";
import { notifyStudentSubmissionSuccess } from "@/lib/student-notifications";
import {
  getStudentAuthContext,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import {
  buildBatchVisibilityWhere,
  validateGitHubUrl,
} from "@/lib/student-portal";
import { isSubmissionLate, paginateList } from "@/lib/submission-helpers";
import { revalidateTrainingPaths, serializeAttachment } from "@/lib/training-modules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  if (ctx.portalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Submission history requires approved enrollment." },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  if (await isTasksComingSoonMode()) {
    return NextResponse.json(
      {
        error:
          "Tasks Coming Soon Mode is enabled. Assignments and submissions are temporarily unavailable.",
        tasksComingSoonMode: true,
      },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const params = request.nextUrl.searchParams;
    const requestedPage = Number(params.get("page") || "1") || 1;
    const requestedPageSize = Math.min(
      25,
      Math.max(1, Number(params.get("pageSize") || "5") || 5)
    );
    const moduleFilter = params.get("module")?.trim() || "";
    const assignmentIdFilter = params.get("assignmentId")?.trim() || "";
    const statusFilter = (params.get("status")?.trim() || "ALL").toUpperCase();
    const search = (params.get("search")?.trim() || "").toLowerCase();

    const rows = await prisma.assignmentSubmission.findMany({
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
      orderBy: [{ submitted_at: "desc" }, { updated_at: "desc" }, { id: "desc" }],
    });

    const mapped = rows.map((sub) => {
      const late = isSubmissionLate(sub.submitted_at, sub.assignment.deadline);
      return {
        id: sub.id,
        assignment_id: sub.assignment_id,
        assignment_title: sub.assignment.title,
        assignment_description: sub.assignment.description,
        module_name: sub.assignment.module_name,
        max_marks: sub.assignment.max_marks,
        deadline: sub.assignment.deadline?.toISOString() ?? null,
        attachments: sub.assignment.attachments.map(serializeAttachment),
        github_url: sub.github_url,
        branch_name: sub.branch_name,
        note: sub.note,
        status: sub.status,
        marks: sub.marks,
        feedback: sub.feedback,
        graded_by: sub.graded_by,
        is_late: late,
        submitted_at: sub.submitted_at.toISOString(),
        updated_at: sub.updated_at.toISOString(),
        graded_at: sub.graded_at?.toISOString() ?? null,
      };
    });

    const stats = {
      totalSubmissions: mapped.length,
      underReview: mapped.filter(
        (s) => s.status === "PENDING_REVIEW" || s.status === "NEEDS_REVISION"
      ).length,
      evaluated: mapped.filter((s) => s.status === "GRADED").length,
      lateSubmissions: mapped.filter((s) => s.is_late).length,
    };

    const modulesSet = new Set<string>();
    const assignmentsMap = new Map<string, { id: string; title: string; module_name: string }>();
    for (const item of mapped) {
      modulesSet.add(item.module_name);
      if (!assignmentsMap.has(item.assignment_id)) {
        assignmentsMap.set(item.assignment_id, {
          id: item.assignment_id,
          title: item.assignment_title,
          module_name: item.module_name,
        });
      }
    }

    const filtered = mapped.filter((item) => {
      if (moduleFilter && moduleFilter !== "ALL" && item.module_name !== moduleFilter) {
        return false;
      }
      if (
        assignmentIdFilter &&
        assignmentIdFilter !== "ALL" &&
        item.assignment_id !== assignmentIdFilter
      ) {
        return false;
      }
      if (statusFilter === "UNDER_REVIEW") {
        if (item.status !== "PENDING_REVIEW" && item.status !== "NEEDS_REVISION") {
          return false;
        }
      } else if (statusFilter === "EVALUATED") {
        if (item.status !== "GRADED") return false;
      } else if (statusFilter === "LATE_SUBMISSION") {
        if (!item.is_late) return false;
      } else if (statusFilter === "NEEDS_REVISION") {
        if (item.status !== "NEEDS_REVISION") return false;
      }

      if (search) {
        const hay = `${item.assignment_title} ${item.module_name} ${item.github_url} ${item.branch_name} ${item.note || ""} ${item.feedback || ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }

      return true;
    });

    const { items, pagination } = paginateList(
      filtered,
      requestedPage,
      requestedPageSize
    );

    return NextResponse.json(
      {
        stats,
        items,
        pagination,
        filterOptions: {
          modules: Array.from(modulesSet).sort((a, b) => a.localeCompare(b)),
          assignments: Array.from(assignmentsMap.values()),
        },
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Student submission history GET error:", error);
    return NextResponse.json(
      { error: "Unable to load submission history." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  if (ctx.portalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Assignments can only be submitted after payment verification approval." },
      { status: 403 }
    );
  }

  if (await isTasksComingSoonMode()) {
    return NextResponse.json(
      {
        error:
          "Tasks Coming Soon Mode is enabled. Submissions are temporarily unavailable.",
        tasksComingSoonMode: true,
      },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const assignmentId = String(body?.assignmentId ?? "").trim();
    const githubUrl = String(body?.githubUrl ?? "").trim();
    const branchName = String(body?.branchName ?? "main").trim() || "main";
    const noteRaw = typeof body?.note === "string" ? body.note.trim() : "";
    const note = noteRaw ? noteRaw.slice(0, 1000) : null;

    if (!assignmentId) {
      return NextResponse.json(
        { error: "Please select an assignment." },
        { status: 400 }
      );
    }

    const urlErr = validateGitHubUrl(githubUrl);
    if (urlErr) {
      return NextResponse.json({ error: urlErr }, { status: 400 });
    }

    if (branchName.length > 80) {
      return NextResponse.json(
        { error: "Branch name must not exceed 80 characters." },
        { status: 400 }
      );
    }

    const legacyFallbackCycle = !ctx.student.cycle_id
      ? await prisma.registrationCycle.findFirst({
          where: { cycle_number: 1 },
          select: { id: true },
        })
      : null;

    const assignment = await prisma.assignment.findFirst({
      where: {
        id: assignmentId,
        is_published: true,
        is_archived: false,
        ...buildBatchVisibilityWhere(
          ctx.student.cycle_id,
          legacyFallbackCycle?.id ?? null
        ),
      },
    });

    if (!assignment) {
      return NextResponse.json(
        { error: "Assignment not found for your enrolled batch." },
        { status: 404 }
      );
    }

    const existing = await prisma.assignmentSubmission.findUnique({
      where: {
        assignment_id_student_id: {
          assignment_id: assignment.id,
          student_id: ctx.student.id,
        },
      },
    });

    if (existing?.status === "GRADED") {
      return NextResponse.json(
        {
          error:
            "This assignment has already been graded. Ask your mentor to mark it as Needs Revision if resubmission is required.",
        },
        { status: 409 }
      );
    }

    const submission = await prisma.assignmentSubmission.upsert({
      where: {
        assignment_id_student_id: {
          assignment_id: assignment.id,
          student_id: ctx.student.id,
        },
      },
      update: {
        github_url: githubUrl,
        branch_name: branchName,
        note,
        status: "PENDING_REVIEW",
      },
      create: {
        assignment_id: assignment.id,
        student_id: ctx.student.id,
        github_url: githubUrl,
        branch_name: branchName,
        note,
        status: "PENDING_REVIEW",
      },
    });

    const submissionKey = body?.clientRequestId
      ? String(body.clientRequestId).trim().slice(0, 80)
      : String(submission.updated_at.getTime());

    await Promise.all([
      notifyStudentSubmissionSuccess({
        studentId: ctx.student.id,
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        submissionKey,
      }).catch((err) => {
        console.warn("Student submission notification error:", err);
      }),
      notifyAdminStudentSubmitted({
        studentId: ctx.student.id,
        studentName: ctx.student.student_name,
        registrationId:
          (ctx.student as { registration_id?: string | null }).registration_id ?? null,
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        submissionId: submission.id,
        submissionKey,
        isResubmission: Boolean(existing),
      }).catch((err) => {
        console.warn("Admin submission notification error:", err);
      }),
    ]);

    revalidateTrainingPaths();

    return NextResponse.json(
      {
        submission: {
          id: submission.id,
          assignment_id: submission.assignment_id,
          assignment_title: assignment.title,
          module_name: assignment.module_name,
          max_marks: assignment.max_marks,
          deadline: assignment.deadline?.toISOString() ?? null,
          is_late: isSubmissionLate(submission.submitted_at, assignment.deadline),
          github_url: submission.github_url,
          branch_name: submission.branch_name,
          note: submission.note,
          status: submission.status,
          marks: submission.marks,
          feedback: submission.feedback,
          submitted_at: submission.submitted_at.toISOString(),
          updated_at: submission.updated_at.toISOString(),
        },
      },
      { status: existing ? 200 : 201, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Student submission error:", error);
    return NextResponse.json(
      { error: "Unable to submit assignment right now." },
      { status: 500 }
    );
  }
}
