import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { prisma } from "@/lib/prisma";
import {
  getStudentAuthContext,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import { listStudentNotificationsSafe } from "@/lib/student-notifications";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function fetchStudentNotificationState(studentId: string) {
  return listStudentNotificationsSafe(studentId, 40);
}

export async function GET() {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }
  if (ctx.portalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Notifications require verified enrollment.", notifications: [], unreadCount: 0 },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const state = await fetchStudentNotificationState(ctx.student.id);
    return NextResponse.json(state, { headers: NO_STORE_CACHE_HEADERS });
  } catch (error) {
    console.error("Student notifications GET error:", error);
    return NextResponse.json(
      { error: "Unable to load notifications." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }
  if (ctx.portalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Notifications require verified enrollment." },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "").trim();

    if (action === "mark_all_read") {
      await prisma.studentNotification.updateMany({
        where: {
          student_id: ctx.student.id,
          is_read: false,
        },
        data: {
          is_read: true,
          read_at: new Date(),
        },
      });
    } else if (action === "mark_read") {
      const notificationId = String(body?.notificationId ?? "").trim();
      if (!notificationId) {
        return NextResponse.json(
          { error: "Notification ID is required." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const updated = await prisma.studentNotification.updateMany({
        where: {
          id: notificationId,
          student_id: ctx.student.id,
          is_read: false,
        },
        data: {
          is_read: true,
          read_at: new Date(),
        },
      });

      if (updated.count === 0) {
        const exists = await prisma.studentNotification.findFirst({
          where: { id: notificationId, student_id: ctx.student.id },
          select: { id: true },
        });
        if (!exists) {
          return NextResponse.json(
            { error: "Notification not found." },
            { status: 404, headers: NO_STORE_CACHE_HEADERS }
          );
        }
      }
    } else {
      return NextResponse.json(
        { error: "Invalid notification action." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const state = await fetchStudentNotificationState(ctx.student.id);
    return NextResponse.json(state, { headers: NO_STORE_CACHE_HEADERS });
  } catch (error) {
    console.error("Student notifications PATCH error:", error);
    return NextResponse.json(
      { error: "Unable to update notification status." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
