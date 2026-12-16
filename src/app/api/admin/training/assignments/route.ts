import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawCycleId = String(body?.cycleId ?? "").trim();
    const cycleId = !rawCycleId || rawCycleId === "ALL" ? null : rawCycleId;
    const title = String(body?.title ?? "").trim();
    const description = String(body?.description ?? "").trim();
    const moduleName = String(body?.moduleName ?? "").trim();
    const deadlineRaw = body?.deadline ? String(body.deadline).trim() : "";
    const maxMarks = Number(body?.maxMarks ?? 100);
    const isPublished = body?.isPublished !== false;

    if (cycleId) {
      const cycleExists = await prisma.registrationCycle.findUnique({
        where: { id: cycleId },
        select: { id: true },
      });
      if (!cycleExists) {
        return NextResponse.json(
          { error: "Selected batch/cycle does not exist." },
          { status: 404 }
        );
      }
    }

    if (title.length < 3 || title.length > 160) {
      return NextResponse.json(
        { error: "Assignment title must be 3 to 160 characters." },
        { status: 400 }
      );
    }

    if (description.length < 10) {
      return NextResponse.json(
        { error: "Assignment description must be at least 10 characters." },
        { status: 400 }
      );
    }

    if (!moduleName) {
      return NextResponse.json(
        { error: "Module name is required." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(maxMarks) || maxMarks < 1 || maxMarks > 1000) {
      return NextResponse.json(
        { error: "Maximum marks must be an integer between 1 and 1000." },
        { status: 400 }
      );
    }

    let deadline: Date | null = null;
    if (deadlineRaw) {
      const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(deadlineRaw)
        ? `${deadlineRaw}:00+05:30`
        : deadlineRaw;
      const parsed = new Date(normalized);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json(
          { error: "Invalid assignment deadline format." },
          { status: 400 }
        );
      }
      deadline = parsed;
    }

    const assignment = await prisma.assignment.create({
      data: {
        cycle_id: cycleId,
        title,
        description,
        module_name: moduleName,
        deadline,
        max_marks: maxMarks,
        is_published: isPublished,
        created_by: session.email,
      },
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    console.error("Admin create assignment error:", error);
    return NextResponse.json(
      { error: "Unable to create assignment." },
      { status: 500 }
    );
  }
}
