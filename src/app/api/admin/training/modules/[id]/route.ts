import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    const existing = await prisma.trainingModule.findUnique({ where: { id } });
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

    const duplicate = await prisma.trainingModule.findFirst({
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

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.trainingModule.update({
        where: { id },
        data: {
          name: nextName,
          description: nextDescription,
          details: nextDetails,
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
    const existing = await prisma.trainingModule.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Training module not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const totalModules = await prisma.trainingModule.count();
    if (totalModules <= 1) {
      return NextResponse.json(
        { error: "At least one training module must remain active." },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const [linkedAssignments, doubtsCount] = await Promise.all([
      prisma.assignment.findMany({
        where: {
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
      prisma.mentorDoubt.count({
        where: {
          module_name: { equals: existing.name, mode: "insensitive" },
        },
      }),
    ]);

    const submissionsCount = linkedAssignments.reduce(
      (sum, a) => sum + a._count.submissions,
      0
    );

    if (linkedAssignments.length > 0 || submissionsCount > 0 || doubtsCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.name}" because it has ${linkedAssignments.length} assignment(s), ${submissionsCount} student submission(s), and ${doubtsCount} mentor doubt(s) linked to it.`,
        },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    await prisma.trainingModule.delete({ where: { id } });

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
