import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    return NextResponse.json({ error: "Assignment ID required." }, { status: 400 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const existing = await prisma.assignment.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
    }

    const updateData: {
      title?: string;
      description?: string;
      module_name?: string;
      deadline?: Date | null;
      max_marks?: number;
      is_published?: boolean;
    } = {};

    if (typeof body.title === "string" && body.title.trim().length >= 3) {
      updateData.title = body.title.trim();
    }
    if (typeof body.description === "string" && body.description.trim().length >= 10) {
      updateData.description = body.description.trim();
    }
    if (typeof body.moduleName === "string" && body.moduleName.trim()) {
      updateData.module_name = body.moduleName.trim();
    }
    if (typeof body.isPublished === "boolean") {
      updateData.is_published = body.isPublished;
    }
    if (body.maxMarks !== undefined) {
      const m = Number(body.maxMarks);
      if (Number.isInteger(m) && m >= 1 && m <= 1000) {
        updateData.max_marks = m;
      }
    }
    if (body.deadline !== undefined) {
      if (!body.deadline) {
        updateData.deadline = null;
      } else {
        const raw = String(body.deadline).trim();
        const parsed = new Date(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? `${raw}:00+05:30` : raw
        );
        if (!Number.isNaN(parsed.getTime())) {
          updateData.deadline = parsed;
        }
      }
    }

    const updated = await prisma.assignment.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({ assignment: updated });
  } catch (error) {
    console.error("Admin update assignment error:", error);
    return NextResponse.json(
      { error: "Unable to update assignment." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    await prisma.assignment.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Admin delete assignment error:", error);
    return NextResponse.json(
      { error: "Unable to delete assignment." },
      { status: 500 }
    );
  }
}
