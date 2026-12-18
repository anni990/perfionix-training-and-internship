import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyStudentAssignmentEvaluated } from "@/lib/student-notifications";
import { revalidateTrainingPaths } from "@/lib/training-modules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Submission ID required." }, { status: 400 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const existing = await prisma.assignmentSubmission.findUnique({
      where: { id },
      include: {
        assignment: { select: { id: true, title: true, max_marks: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    }

    const status =
      body?.status === "NEEDS_REVISION"
        ? "NEEDS_REVISION"
        : body?.status === "PENDING_REVIEW"
          ? "PENDING_REVIEW"
          : "GRADED";

    const feedback =
      typeof body?.feedback === "string"
        ? body.feedback.trim().slice(0, 2000) || null
        : existing.feedback;

    let marks: number | null = existing.marks;
    if (status === "GRADED") {
      if (body?.marks === undefined || body?.marks === null || body?.marks === "") {
        return NextResponse.json(
          { error: "Marks are required when marking an assignment as Graded." },
          { status: 400 }
        );
      }
      const parsedMarks = Number(body.marks);
      if (
        !Number.isInteger(parsedMarks) ||
        parsedMarks < 0 ||
        parsedMarks > existing.assignment.max_marks
      ) {
        return NextResponse.json(
          {
            error: `Marks must be an integer between 0 and ${existing.assignment.max_marks}.`,
          },
          { status: 400 }
        );
      }
      marks = parsedMarks;
    } else if (body?.marks !== undefined && body?.marks !== null && body?.marks !== "") {
      const parsedMarks = Number(body.marks);
      if (
        Number.isInteger(parsedMarks) &&
        parsedMarks >= 0 &&
        parsedMarks <= existing.assignment.max_marks
      ) {
        marks = parsedMarks;
      }
    }

    const updated = await prisma.assignmentSubmission.update({
      where: { id },
      data: {
        status,
        marks,
        feedback,
        graded_by: session.email,
        graded_at: status === "GRADED" ? new Date() : existing.graded_at,
      },
    });

    const evaluationChanged =
      status === "GRADED" ||
      status === "NEEDS_REVISION" ||
      existing.feedback !== feedback ||
      existing.marks !== marks;

    if (evaluationChanged) {
      await notifyStudentAssignmentEvaluated({
        studentId: existing.student_id,
        assignmentId: existing.assignment.id,
        assignmentTitle: existing.assignment.title,
        maxMarks: existing.assignment.max_marks,
        status,
        marks,
        feedback,
        evaluationKey: `${status}:${marks ?? "none"}:${updated.updated_at.getTime()}`,
      }).catch((err) => {
        console.warn("Student evaluation notification error:", err);
      });
    }

    revalidateTrainingPaths();

    return NextResponse.json(
      { submission: updated },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin grade submission error:", error);
    return NextResponse.json(
      { error: "Unable to grade assignment submission." },
      { status: 500 }
    );
  }
}
