import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  notifyStudentDoubtReply,
  notifyStudentDoubtResolved,
} from "@/lib/student-notifications";
import { revalidateTrainingPaths } from "@/lib/training-modules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { error: "Doubt ID required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const replyMessage =
      typeof body?.replyMessage === "string"
        ? body.replyMessage.replace(/\r\n/g, "\n").trim()
        : "";
    const status =
      body?.status === "RESOLVED"
        ? "RESOLVED"
        : body?.status === "PENDING"
          ? "PENDING"
          : null;

    const existing = await prisma.mentorDoubt.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Doubt not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (!replyMessage && !status) {
      return NextResponse.json(
        { error: "Provide a reply message or a status update." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const now = new Date();
    const hasResolvedByField = Boolean(
      (
        Prisma as unknown as {
          MentorDoubtScalarFieldEnum?: Record<string, string>;
        }
      ).MentorDoubtScalarFieldEnum?.resolved_by
    );

    const { updated, createdReplyId, resolvedByValue } = await prisma.$transaction(
      async (tx) => {
        let replyId: string | null = null;
        if (replyMessage) {
          const reply = await tx.doubtReply.create({
            data: {
              doubt_id: id,
              author_role: "ADMIN",
              author_name: session.email,
              message: replyMessage.slice(0, 3000),
            },
          });
          replyId = reply.id;
        }

        const nextStatus = status ?? existing.status;
        const nextResolvedAt =
          nextStatus === "RESOLVED"
            ? existing.status === "RESOLVED" && existing.resolved_at
              ? existing.resolved_at
              : now
            : null;
        const existingResolvedBy =
          (existing as { resolved_by?: string | null }).resolved_by ?? null;
        const nextResolvedBy =
          nextStatus === "RESOLVED"
            ? existing.status === "RESOLVED" && existingResolvedBy
              ? existingResolvedBy
              : session.email
            : null;

        const savedDoubt = await tx.mentorDoubt.update({
          where: { id },
          data: hasResolvedByField
            ? {
                status: nextStatus,
                resolved_at: nextResolvedAt,
                resolved_by: nextResolvedBy,
              }
            : {
                status: nextStatus,
                resolved_at: nextResolvedAt,
              },
          include: {
            student: {
              select: {
                id: true,
                registration_id: true,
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
        });

        if (!hasResolvedByField) {
          await tx.$executeRaw`
            UPDATE "MentorDoubt"
            SET "resolved_by" = ${nextResolvedBy}
            WHERE "id" = ${id}
          `;
        }

        return {
          updated: savedDoubt,
          createdReplyId: replyId,
          resolvedByValue:
            (savedDoubt as { resolved_by?: string | null }).resolved_by ??
            nextResolvedBy,
        };
      }
    );

    if (createdReplyId) {
      await notifyStudentDoubtReply({
        studentId: existing.student_id,
        doubtId: updated.id,
        doubtTitle: updated.title,
        replyId: createdReplyId,
      });
    }

    if (status === "RESOLVED" && existing.status !== "RESOLVED") {
      await notifyStudentDoubtResolved({
        studentId: existing.student_id,
        doubtId: updated.id,
        doubtTitle: updated.title,
        resolvedKey: updated.updated_at.toISOString(),
      });
    }

    revalidateTrainingPaths();

    return NextResponse.json(
      {
        doubt: {
          id: updated.id,
          student_id: updated.student.id,
          enrollment_id: updated.student.registration_id ?? updated.student.id,
          student_name: updated.student.student_name,
          student_email: updated.student.email,
          cycle_id: updated.cycle_id ?? updated.student.cycle_id,
          cycle_name:
            updated.cycle?.name ??
            updated.student.cycle?.name ??
            "Unassigned",
          module_name: updated.module_name,
          assignment_title: updated.assignment?.title ?? null,
          title: updated.title,
          description: updated.description,
          has_screenshot: Boolean(updated.screenshot_url),
          screenshot_api_url: updated.screenshot_url
            ? `/api/student/doubts/${updated.id}/image`
            : null,
          status: updated.status,
          resolved_at: updated.resolved_at?.toISOString() ?? null,
          resolved_by: resolvedByValue ?? null,
          created_at: updated.created_at.toISOString(),
          updated_at: updated.updated_at.toISOString(),
          replies: updated.replies.map((r) => ({
            id: r.id,
            author_role: r.author_role,
            author_name: r.author_name,
            message: r.message,
            created_at: r.created_at.toISOString(),
          })),
        },
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin doubt reply error:", error);
    return NextResponse.json(
      { error: "Unable to update student doubt." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
