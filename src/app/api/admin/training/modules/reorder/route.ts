import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listDynamicTrainingModules } from "@/lib/training-modules";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const orderedIds = Array.isArray(body?.orderedIds)
      ? body.orderedIds.map((x: unknown) => String(x ?? "").trim()).filter(Boolean)
      : [];

    const existing = await prisma.trainingModule.findMany({
      select: { id: true },
    });

    if (orderedIds.length !== existing.length) {
      return NextResponse.json(
        { error: "Reorder list must include every active module exactly once." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const existingSet = new Set(existing.map((m) => m.id));
    const seen = new Set<string>();
    for (const id of orderedIds) {
      if (!existingSet.has(id) || seen.has(id)) {
        return NextResponse.json(
          { error: "Invalid module ID in reorder payload." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      seen.add(id);
    }

    await prisma.$transaction(
      orderedIds.map((id: string, index: number) =>
        prisma.trainingModule.update({
          where: { id },
          data: { sort_order: index },
        })
      )
    );

    for (const p of ["/admin/training", "/student/dashboard"]) {
      try {
        revalidatePath(p);
      } catch {
        // ignore outside request context
      }
    }

    const modules = await listDynamicTrainingModules();
    return NextResponse.json({ modules }, { headers: NO_STORE_CACHE_HEADERS });
  } catch (error) {
    console.error("Admin reorder modules error:", error);
    return NextResponse.json(
      { error: "Unable to reorder training modules." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
