import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  cleanupRemovedModulePdfs,
  normalizeModulePracticeQuestions,
  normalizeModuleReferenceMaterials,
  normalizeModuleSubtopics,
  validateModulePracticeQuestions,
  validateModuleReferenceMaterials,
  validateModuleSubtopics,
} from "@/lib/training-modules";

export const dynamic = "force-dynamic";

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
      { error: "Module ID is required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const existing = await db.trainingModule.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Training module not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const body = await request.json().catch(() => ({}));
    const nextName =
      body.name !== undefined ? String(body.name ?? "").trim() : existing.name;
    const nextDescription =
      body.description !== undefined
        ? String(body.description ?? "").trim()
        : existing.description;
    const nextDetails =
      body.details !== undefined
        ? String(body.details ?? "").trim()
        : existing.details;

    if (nextName.length < 2 || nextName.length > 100) {
      return NextResponse.json(
        { error: "Module name must be between 2 and 100 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (nextDescription.length > 500) {
      return NextResponse.json(
        { error: "Module description must not exceed 500 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (nextDetails.length > 2000) {
      return NextResponse.json(
        { error: "Module details must not exceed 2000 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const duplicate = await db.trainingModule.findFirst({
      where: {
        id: { not: id },
        name: {
          equals: nextName,
          mode: "insensitive",
        },
      },
      select: { id: true },
    });

    if (duplicate) {
      return NextResponse.json(
        { error: "Another training module already uses this name." },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const prevSubtopics = normalizeModuleSubtopics(
      (existing as { subtopics?: unknown }).subtopics
    );
    const prevRefs = normalizeModuleReferenceMaterials(
      (existing as { reference_materials?: unknown }).reference_materials
    );
    const prevPracticeQuestions = normalizeModulePracticeQuestions(
      (existing as { practice_questions?: unknown }).practice_questions
    );

    let nextSubtopics = prevSubtopics;
    if (body.subtopics !== undefined) {
      const subRes = validateModuleSubtopics(body.subtopics);
      if (!subRes.ok) {
        return NextResponse.json(
          { error: subRes.error },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      nextSubtopics = subRes.items;
    }

    let nextRefs = prevRefs;
    if (body.reference_materials !== undefined) {
      const refRes = validateModuleReferenceMaterials(body.reference_materials);
      if (!refRes.ok) {
        return NextResponse.json(
          { error: refRes.error },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      nextRefs = refRes.items;
    }

    let nextPracticeQuestions = prevPracticeQuestions;
    if (body.practice_questions !== undefined) {
      const pqRes = validateModulePracticeQuestions(body.practice_questions);
      if (!pqRes.ok) {
        return NextResponse.json(
          { error: pqRes.error },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      nextPracticeQuestions = pqRes.items;
    }

    const updated = await db.$transaction(async (tx) => {
      const saved = await tx.trainingModule.update({
        where: { id },
        data: {
          name: nextName,
          description: nextDescription,
          details: nextDetails,
          subtopics: nextSubtopics,
          reference_materials: nextRefs,
          practice_questions: nextPracticeQuestions,
        },
      });

      // Preserve & sync all existing assignments and doubts referencing this module
      if (nextName !== existing.name) {
        await tx.assignment.updateMany({
          where: {
            OR: [
              { module_id: id },
              {
                module_name: {
                  equals: existing.name,
                  mode: "insensitive",
                },
              },
            ],
          },
          data: {
            module_id: id,
            module_name: nextName,
          },
        });

        await tx.mentorDoubt.updateMany({
          where: {
            module_name: {
              equals: existing.name,
              mode: "insensitive",
            },
          },
          data: {
            module_name: nextName,
          },
        });

        await tx.trainingMeeting.updateMany({
          where: {
            OR: [
              { module_id: id },
              {
                module_name: {
                  equals: existing.name,
                  mode: "insensitive",
                },
              },
            ],
          },
          data: {
            module_id: id,
            module_name: nextName,
          },
        });
      } else {
        await tx.assignment.updateMany({
          where: {
            module_id: null,
            module_name: {
              equals: existing.name,
              mode: "insensitive",
            },
          },
          data: { module_id: id },
        });
      }

      return saved;
    });

    // Clean up any PDFs removed or replaced during module edit
    const keptUrls = new Set<string>();
    for (const s of nextSubtopics) {
      if (s.pdf_url) keptUrls.add(s.pdf_url);
    }
    for (const r of nextRefs) {
      if (r.pdf_url) keptUrls.add(r.pdf_url);
    }
    await cleanupRemovedModulePdfs([...prevSubtopics, ...prevRefs], keptUrls);

    for (const p of ["/admin/training", "/student/dashboard"]) {
      try {
        revalidatePath(p);
      } catch {
        // ignore outside request context
      }
    }

    return NextResponse.json(
      {
        module: {
          ...updated,
          created_at: updated.created_at.toISOString(),
          updated_at: updated.updated_at.toISOString(),
        },
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin update module error:", error);
    return NextResponse.json(
      { error: "Unable to update training module." },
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
      { error: "Module ID is required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const existing = await db.trainingModule.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Training module not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const totalModules = await db.trainingModule.count();
    if (totalModules <= 1) {
      return NextResponse.json(
        { error: "At least one training module must remain active." },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const [linkedActiveAssignments, pendingDoubts, existingStudents] =
      await Promise.all([
        db.assignment.findMany({
          where: {
            is_archived: false,
            OR: [
              { module_id: id },
              { module_name: { equals: existing.name, mode: "insensitive" } },
            ],
          },
          select: {
            id: true,
            _count: { select: { submissions: true } },
          },
        }),
        db.mentorDoubt.findMany({
          where: {
            status: "PENDING",
            module_name: { equals: existing.name, mode: "insensitive" },
          },
          select: {
            id: true,
            student_id: true,
          },
        }),
        db.student.findMany({
          select: { id: true },
        }),
      ]);

    const validStudentIds = new Set(existingStudents.map((s) => s.id));
    const activeDoubtsCount = pendingDoubts.filter((d) =>
      validStudentIds.has(d.student_id)
    ).length;

    const submissionsCount = linkedActiveAssignments.reduce(
      (sum, a) => sum + a._count.submissions,
      0
    );

    if (
      linkedActiveAssignments.length > 0 ||
      submissionsCount > 0 ||
      activeDoubtsCount > 0
    ) {
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.name}" because it has ${linkedActiveAssignments.length} active assignment(s), ${submissionsCount} student submission(s), and ${activeDoubtsCount} pending mentor doubt(s) linked to it.`,
        },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    await db.$transaction(async (tx) => {
      // Preserve historical archived assignments & meetings while unlinking module_id
      await tx.assignment.updateMany({
        where: { module_id: id },
        data: { module_id: null },
      });
      await tx.trainingMeeting.updateMany({
        where: { module_id: id },
        data: { module_id: null },
      });
      await tx.trainingModule.delete({ where: { id } });
    });

    // Clean up module PDFs from storage after DB deletion succeeds
    const prevSubtopics = normalizeModuleSubtopics(
      (existing as { subtopics?: unknown }).subtopics
    );
    const prevRefs = normalizeModuleReferenceMaterials(
      (existing as { reference_materials?: unknown }).reference_materials
    );
    const prevPracticeQuestions = normalizeModulePracticeQuestions(
      (existing as { practice_questions?: unknown }).practice_questions
    );
    await cleanupRemovedModulePdfs([...prevSubtopics, ...prevRefs], new Set());

    for (const p of ["/admin/training", "/student/dashboard"]) {
      try {
        revalidatePath(p);
      } catch {
        // ignore outside request context
      }
    }

    return NextResponse.json(
      { deleted: true, id },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin delete module error:", error);
    return NextResponse.json(
      { error: "Unable to delete training module." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
