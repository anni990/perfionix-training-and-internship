import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  ensureDefaultTrainingModules,
  listDynamicTrainingModules,
  validateModulePracticeQuestions,
  validateModuleReferenceMaterials,
  validateModuleSubtopics,
} from "@/lib/training-modules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const modules = await listDynamicTrainingModules();
    return NextResponse.json({ modules }, { headers: NO_STORE_CACHE_HEADERS });
  } catch (error) {
    console.error("Admin list modules error:", error);
    return NextResponse.json(
      { error: "Unable to load training modules." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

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
    const name = String(body?.name ?? "").trim();
    const description = String(body?.description ?? "").trim();
    const details = String(body?.details ?? "").trim();

    if (name.length < 2 || name.length > 100) {
      return NextResponse.json(
        { error: "Module name must be between 2 and 100 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (description.length > 500) {
      return NextResponse.json(
        { error: "Module description must not exceed 500 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (details.length > 2000) {
      return NextResponse.json(
        { error: "Module details must not exceed 2000 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const duplicate = await db.trainingModule.findFirst({
      where: {
        name: {
          equals: name,
          mode: "insensitive",
        },
      },
      select: { id: true },
    });

    if (duplicate) {
      return NextResponse.json(
        { error: "A training module with this name already exists." },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const subtopicsRes = validateModuleSubtopics(body?.subtopics);
    if (!subtopicsRes.ok) {
      return NextResponse.json(
        { error: subtopicsRes.error },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const refsRes = validateModuleReferenceMaterials(body?.reference_materials);
    if (!refsRes.ok) {
      return NextResponse.json(
        { error: refsRes.error },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const pqRes = validateModulePracticeQuestions(body?.practice_questions);
    if (!pqRes.ok) {
      return NextResponse.json(
        { error: pqRes.error },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const maxSort = await db.trainingModule.aggregate({
      _max: { sort_order: true },
    });
    const nextOrder = (maxSort._max.sort_order ?? -1) + 1;

    const created = await db.trainingModule.create({
      data: {
        name,
        description,
        details,
        sort_order: nextOrder,
        subtopics: subtopicsRes.items,
        reference_materials: refsRes.items,
        practice_questions: pqRes.items,
      },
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
          ...created,
          assignments_count: 0,
          submissions_count: 0,
          doubts_count: 0,
          created_at: created.created_at.toISOString(),
          updated_at: created.updated_at.toISOString(),
        },
      },
      { status: 201, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin create module error:", error);
    return NextResponse.json(
      { error: "Unable to create training module." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
