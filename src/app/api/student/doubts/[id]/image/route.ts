import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { fetchPaymentScreenshotBuffer } from "@/lib/cloudinary";
import { isTasksComingSoonMode } from "@/lib/payment-gateway";
import { prisma } from "@/lib/prisma";
import { getStudentAuthContext } from "@/lib/student-auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Doubt ID is required." }, { status: 400 });
  }

  const [adminSession, studentCtx] = await Promise.all([
    getAdminSession(),
    getStudentAuthContext(),
  ]);

  if (!adminSession && !studentCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!adminSession && (await isTasksComingSoonMode())) {
    return NextResponse.json(
      {
        error: "Tasks Coming Soon Mode is enabled. Doubt images are temporarily unavailable.",
        tasksComingSoonMode: true,
      },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const doubt = await prisma.mentorDoubt.findUnique({
    where: { id },
    select: {
      id: true,
      student_id: true,
      screenshot_url: true,
    },
  });

  if (!doubt || !doubt.screenshot_url) {
    return NextResponse.json({ error: "Screenshot not found." }, { status: 404 });
  }

  if (!adminSession && studentCtx?.student.id !== doubt.student_id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const fileData = await fetchPaymentScreenshotBuffer(doubt.screenshot_url);
    if (!fileData) {
      return NextResponse.json({ error: "Screenshot unavailable." }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(fileData.buffer), {
      status: 200,
      headers: {
        "Content-Type": fileData.contentType,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Doubt screenshot fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load doubt screenshot." },
      { status: 500 }
    );
  }
}
