import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { deleteAssignmentDocument } from "@/lib/cloudinary";
import { parseIstInputToDate } from "@/lib/ist-time";
import { prisma } from "@/lib/prisma";
import { notifyEligibleStudentsForAssignment } from "@/lib/student-notifications";
import {
  attachDocumentsToAssignment,
  AttachmentLinkError,
  ensureDefaultTrainingModules,
  revalidateTrainingPaths,
  serializeAdminAssignment,
} from "@/lib/training-modules";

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
      { error: "Assignment ID required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    await ensureDefaultTrainingModules();

    const body = await request.json().catch(() => ({}));
    const existing = await prisma.assignment.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Assignment not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (existing.is_archived) {
      return NextResponse.json(
        { error: "Archived assignments cannot be modified." },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const updateData: {
      cycle_id?: string | null;
      module_id?: string;
      title?: string;
      description?: string;
      module_name?: string;
      deadline?: Date | null;
      max_marks?: number;
      is_published?: boolean;
    } = {};

    if (body.cycleId !== undefined) {
      const rawCycleId = String(body.cycleId ?? "").trim();
      const nextCycleId = !rawCycleId || rawCycleId === "ALL" ? null : rawCycleId;
      if (nextCycleId) {
        const cycleExists = await prisma.registrationCycle.findUnique({
          where: { id: nextCycleId },
          select: { id: true },
        });
        if (!cycleExists) {
          return NextResponse.json(
            { error: "Selected batch/cycle does not exist." },
            { status: 404, headers: NO_STORE_CACHE_HEADERS }
          );
        }
      }
      updateData.cycle_id = nextCycleId;
    }

    if (body.title !== undefined) {
      const title = String(body.title ?? "").trim();
      if (title.length < 3 || title.length > 160) {
        return NextResponse.json(
          { error: "Assignment title must be 3 to 160 characters." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      updateData.title = title;
    }

    if (body.description !== undefined) {
      const description = String(body.description ?? "").trim();
      if (description.length < 10) {
        return NextResponse.json(
          { error: "Assignment description must be at least 10 characters." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      updateData.description = description;
    }

    if (body.moduleId !== undefined || body.moduleName !== undefined) {
      const moduleIdInput = body.moduleId ? String(body.moduleId).trim() : "";
      const moduleNameInput = String(body.moduleName ?? "").trim();
      const resolvedModule = moduleIdInput
        ? await prisma.trainingModule.findUnique({ where: { id: moduleIdInput } })
        : moduleNameInput
          ? await prisma.trainingModule.findFirst({
              where: { name: { equals: moduleNameInput, mode: "insensitive" } },
            })
          : null;
      if (!resolvedModule) {
        return NextResponse.json(
          { error: "Please select a valid training module." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      updateData.module_id = resolvedModule.id;
      updateData.module_name = resolvedModule.name;
    }

    if (typeof body.isPublished === "boolean") {
      updateData.is_published = body.isPublished;
    }

    if (body.maxMarks !== undefined) {
      const m = Number(body.maxMarks);
      if (!Number.isInteger(m) || m < 1 || m > 1000) {
        return NextResponse.json(
          { error: "Maximum marks must be an integer between 1 and 1000." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      updateData.max_marks = m;
    }

    if (body.deadline !== undefined) {
      if (!body.deadline) {
        updateData.deadline = null;
      } else {
        const raw = String(body.deadline).trim();
        const parsed = parseIstInputToDate(raw);
        if (!parsed) {
          return NextResponse.json(
            { error: "Invalid assignment deadline date or time (IST)." },
            { status: 400, headers: NO_STORE_CACHE_HEADERS }
          );
        }
        const changedDeadline =
          !existing.deadline ||
          Math.abs(parsed.getTime() - existing.deadline.getTime()) > 60_000;
        if (changedDeadline && parsed <= new Date()) {
          return NextResponse.json(
            {
              error:
                "Updated assignment deadline must be set to a future date and time (IST).",
            },
            { status: 400, headers: NO_STORE_CACHE_HEADERS }
          );
        }
        updateData.deadline = parsed;
      }
    }

    const attachmentIds: string[] | null = Array.isArray(body?.attachmentIds)
      ? body.attachmentIds
          .map((x: unknown) => String(x ?? "").trim())
          .filter(Boolean)
      : null;

    const existingDeadlineMs = existing.deadline?.getTime() ?? null;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.assignment.update({
        where: { id },
        data: updateData,
      });

      if (attachmentIds && attachmentIds.length > 0) {
        await attachDocumentsToAssignment(tx, id, attachmentIds);
      }

      return tx.assignment.findUniqueOrThrow({
        where: { id },
        include: {
          cycle: { select: { id: true, name: true, cycle_number: true } },
          submissions: { select: { id: true, status: true } },
          attachments: {
            orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
          },
        },
      });
    });

    // Generate student notifications only when assignment is published (never for drafts)
    if (updated.is_published && !updated.is_archived) {
      const eventKey = body?.clientMutationId
        ? String(body.clientMutationId).trim().slice(0, 80)
        : String(updated.updated_at.getTime());

      if (!existing.is_published) {
        await notifyEligibleStudentsForAssignment({
          assignment: updated,
          type: "ASSIGNMENT_PUBLISHED",
          eventKey: "initial",
        }).catch((err) => console.warn("Transition publish notification error:", err));
      } else {
        const nextDeadlineMs = updated.deadline?.getTime() ?? null;
        const deadlineChanged = existingDeadlineMs !== nextDeadlineMs;
        const detailsChanged =
          updated.title !== existing.title ||
          updated.description !== existing.description ||
          updated.module_name !== existing.module_name ||
          updated.cycle_id !== existing.cycle_id ||
          updated.max_marks !== existing.max_marks;

        if (detailsChanged) {
          await notifyEligibleStudentsForAssignment({
            assignment: updated,
            type: "ASSIGNMENT_UPDATED",
            eventKey,
          }).catch((err) => console.warn("Assignment updated notification error:", err));
        }

        if (deadlineChanged) {
          await notifyEligibleStudentsForAssignment({
            assignment: updated,
            type: "ASSIGNMENT_DEADLINE_UPDATED",
            eventKey,
          }).catch((err) => console.warn("Assignment deadline notification error:", err));
        }
      }
    }

    revalidateTrainingPaths();

    return NextResponse.json(
      { assignment: serializeAdminAssignment(updated) },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    if (error instanceof AttachmentLinkError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    console.error("Admin update assignment error:", error);
    return NextResponse.json(
      { error: "Unable to update assignment." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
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
      { error: "Assignment ID required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const existing = await prisma.assignment.findUnique({
      where: { id },
      select: {
        id: true,
        is_archived: true,
        attachments: {
          select: {
            storage_url: true,
            cloudinary_public_id: true,
          },
        },
        _count: {
          select: { submissions: true },
        },
      },
    });

    if (!existing || existing.is_archived) {
      return NextResponse.json(
        { error: "Assignment not found or already deleted." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const submissionsCount = existing._count.submissions;

    if (submissionsCount > 0) {
      // Preserve student submission history and attachment references while hiding from active portals
      await prisma.assignment.update({
        where: { id },
        data: {
          is_archived: true,
          is_published: false,
          archived_at: new Date(),
        },
      });

      revalidateTrainingPaths();

      return NextResponse.json(
        {
          ok: true,
          deleted: true,
          mode: "archived",
          preservedSubmissions: submissionsCount,
          message: `Assignment archived and removed from student dashboards (${submissionsCount} student submission record(s) preserved).`,
        },
        { headers: NO_STORE_CACHE_HEADERS }
      );
    }

    // No student submissions exist: safely hard-delete assignment + attachments and remove Cloudinary assets
    await prisma.assignment.delete({ where: { id } });

    for (const att of existing.attachments) {
      await deleteAssignmentDocument(att.storage_url, att.cloudinary_public_id);
    }

    revalidateTrainingPaths();

    return NextResponse.json(
      {
        ok: true,
        deleted: true,
        mode: "hard_delete",
        preservedSubmissions: 0,
        message: "Assignment deleted successfully.",
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin delete assignment error:", error);
    return NextResponse.json(
      { error: "Unable to delete assignment." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
