import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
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

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    await ensureDefaultTrainingModules();

    const body = await request.json().catch(() => ({}));
    const rawCycleId = String(body?.cycleId ?? "").trim();
    const cycleId = !rawCycleId || rawCycleId === "ALL" ? null : rawCycleId;
    const title = String(body?.title ?? "").trim();
    const description = String(body?.description ?? "").trim();
    const moduleIdInput = body?.moduleId ? String(body.moduleId).trim() : "";
    const moduleNameInput = String(body?.moduleName ?? "").trim();
    const deadlineRaw = body?.deadline ? String(body.deadline).trim() : "";
    const maxMarks = Number(body?.maxMarks ?? 100);
    const isPublished = body?.isPublished !== false;
    const clientRequestIdRaw = body?.clientRequestId
      ? String(body.clientRequestId).trim().slice(0, 128)
      : "";
    const clientRequestId = clientRequestIdRaw || null;
    const attachmentIds: string[] = Array.isArray(body?.attachmentIds)
      ? body.attachmentIds
          .map((x: unknown) => String(x ?? "").trim())
          .filter(Boolean)
      : [];

    // Idempotency check prevents duplicate creation on double-clicks or network retries
    if (clientRequestId) {
      const existingByRequest = await prisma.assignment.findUnique({
        where: { client_request_id: clientRequestId },
        include: {
          cycle: { select: { id: true, name: true, cycle_number: true } },
          submissions: { select: { id: true, status: true } },
          attachments: {
            orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
          },
        },
      });
      if (existingByRequest) {
        return NextResponse.json(
          {
            assignment: serializeAdminAssignment(existingByRequest),
            deduplicated: true,
          },
          { status: 200, headers: NO_STORE_CACHE_HEADERS }
        );
      }
    }

    if (cycleId) {
      const cycleExists = await prisma.registrationCycle.findUnique({
        where: { id: cycleId },
        select: { id: true },
      });
      if (!cycleExists) {
        return NextResponse.json(
          { error: "Selected batch/cycle does not exist." },
          { status: 404, headers: NO_STORE_CACHE_HEADERS }
        );
      }
    }

    if (title.length < 3 || title.length > 160) {
      return NextResponse.json(
        { error: "Assignment title must be 3 to 160 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (description.length < 10) {
      return NextResponse.json(
        { error: "Assignment description must be at least 10 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const resolvedModule = moduleIdInput
      ? await prisma.trainingModule.findUnique({
          where: { id: moduleIdInput },
        })
      : moduleNameInput
        ? await prisma.trainingModule.findFirst({
            where: {
              name: { equals: moduleNameInput, mode: "insensitive" },
            },
          })
        : null;

    if (!resolvedModule) {
      return NextResponse.json(
        { error: "Please select a valid training module." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (!Number.isInteger(maxMarks) || maxMarks < 1 || maxMarks > 1000) {
      return NextResponse.json(
        { error: "Maximum marks must be an integer between 1 and 1000." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    let deadline: Date | null = null;
    if (deadlineRaw) {
      const parsed = parseIstInputToDate(deadlineRaw);
      if (!parsed) {
        return NextResponse.json(
          { error: "Invalid assignment deadline date or time (IST)." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      if (parsed <= new Date()) {
        return NextResponse.json(
          { error: "Assignment deadline must be set to a future date and time (IST)." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      deadline = parsed;
    }

    const assignment = await prisma.$transaction(async (tx) => {
      const created = await tx.assignment.create({
        data: {
          cycle_id: cycleId,
          module_id: resolvedModule.id,
          client_request_id: clientRequestId,
          title,
          description,
          module_name: resolvedModule.name,
          deadline,
          max_marks: maxMarks,
          is_published: isPublished,
          is_archived: false,
          created_by: session.email,
        },
      });

      await attachDocumentsToAssignment(tx, created.id, attachmentIds);

      return tx.assignment.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          cycle: { select: { id: true, name: true, cycle_number: true } },
          submissions: { select: { id: true, status: true } },
          attachments: {
            orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
          },
        },
      });
    });

    await notifyEligibleStudentsForAssignment({
      assignment,
      type: "ASSIGNMENT_PUBLISHED",
      eventKey: "initial",
    }).catch((err) => {
      console.warn("Assignment publish notification dispatch failed:", err);
    });

    revalidateTrainingPaths();

    return NextResponse.json(
      { assignment: serializeAdminAssignment(assignment) },
      { status: 201, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    if (error instanceof AttachmentLinkError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    console.error("Admin create assignment error:", error);
    return NextResponse.json(
      { error: "Unable to create assignment." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
