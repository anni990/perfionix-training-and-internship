import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import {
  listAdminNotificationsSafe,
  markAdminNotificationReadSafe,
} from "@/lib/admin-notifications";
import { getAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const state = await listAdminNotificationsSafe(35);
    return NextResponse.json(state, { headers: NO_STORE_CACHE_HEADERS });
  } catch (error) {
    console.error("Admin notifications GET error:", error);
    return NextResponse.json(
      { error: "Unable to load admin notifications." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "").trim();

    if (action === "mark_all_read") {
      await markAdminNotificationReadSafe();
    } else if (action === "mark_read") {
      const notificationId = String(body?.notificationId ?? "").trim();
      if (!notificationId) {
        return NextResponse.json(
          { error: "Notification ID is required." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      await markAdminNotificationReadSafe(notificationId);
    } else {
      return NextResponse.json(
        { error: "Invalid notification action." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const state = await listAdminNotificationsSafe(35);
    return NextResponse.json(state, { headers: NO_STORE_CACHE_HEADERS });
  } catch (error) {
    console.error("Admin notifications PATCH error:", error);
    return NextResponse.json(
      { error: "Unable to update admin notifications." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
