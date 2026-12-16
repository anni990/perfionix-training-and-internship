import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getStudentAuthContext,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import {
  buildBatchVisibilityWhere,
  validateGitHubUrl,
} from "@/lib/student-portal";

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

    return NextResponse.json(
      {
        submission: {
          id: submission.id,
          assignment_id: submission.assignment_id,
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
      { status: existing ? 200 : 201 }
    );
  } catch (error) {
    console.error("Student submission error:", error);
    return NextResponse.json(
      { error: "Unable to submit assignment right now." },
      { status: 500 }
    );
  }
}
