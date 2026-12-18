import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import {
  getTasksComingSoonSettings,
  updateTasksComingSoonMode,
} from "@/lib/payment-gateway";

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
    const settings = await getTasksComingSoonSettings();
    return NextResponse.json(settings, {
      status: 200,
      headers: NO_STORE_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("Admin tasks mode config GET error:", error);
    return NextResponse.json(
      { error: "Failed to load Tasks Coming Soon Mode settings." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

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
    let targetEnabled: boolean | null = null;

    if (typeof body?.tasksComingSoonMode === "boolean") {
      targetEnabled = body.tasksComingSoonMode;
    } else if (typeof body?.enabled === "boolean") {
      targetEnabled = body.enabled;
    }

    if (targetEnabled === null) {
      return NextResponse.json(
        {
          error:
            "Provide boolean tasksComingSoonMode or enabled to update Tasks Coming Soon Mode.",
        },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const updated = await updateTasksComingSoonMode({
      enabled: targetEnabled,
      updatedBy: session.email,
    });

    return NextResponse.json(updated, {
      status: 200,
      headers: NO_STORE_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("Admin tasks mode config PATCH error:", error);
    return NextResponse.json(
      { error: "Failed to update Tasks Coming Soon Mode." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
