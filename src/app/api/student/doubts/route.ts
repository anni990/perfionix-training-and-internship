import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { deletePaymentScreenshot, storeDoubtScreenshot } from "@/lib/cloudinary";
import { isTasksComingSoonMode } from "@/lib/payment-gateway";
import { db } from "@/lib/db";
import {
  getStudentAuthContext,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import { buildBatchVisibilityWhere } from "@/lib/student-portal";
import {
  detectImageSignature,
  INVALID_SCREENSHOT_FORMAT_ERROR,
  MAX_SCREENSHOT_BYTES,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }
  if (ctx.portalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Doubt desk access is locked until payment verification is approved." },
      { status: 403 }
    );
  }

  if (await isTasksComingSoonMode()) {
    return NextResponse.json(
      {
        error:
          "Tasks Coming Soon Mode is enabled. Doubt Desk is temporarily unavailable.",
        tasksComingSoonMode: true,
      },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const doubts = await db.mentorDoubt.findMany({
    where: { student_id: ctx.student.id },
    include: {
      assignment: { select: { id: true, title: true, module_name: true } },
      replies: { orderBy: { created_at: "asc" } },
    },
    orderBy: { created_at: "desc" },
  });

  return NextResponse.json({
    doubts: doubts.map((d) => ({
      id: d.id,
      title: d.title,
      module_name: d.module_name,
      assignment_id: d.assignment_id,
      assignment_title: d.assignment?.title ?? null,
      description: d.description,
      has_screenshot: Boolean(d.screenshot_url),
      screenshot_api_url: d.screenshot_url
        ? `/api/student/doubts/${d.id}/image`
        : null,
      status: d.status,
      resolved_at: d.resolved_at?.toISOString() ?? null,
      resolved_by: d.resolved_by ?? null,
      created_at: d.created_at.toISOString(),
      updated_at: d.updated_at.toISOString(),
      replies: d.replies.map((r) => ({
        id: r.id,
        author_role: r.author_role,
        author_name: r.author_name,
        message: r.message,
        created_at: r.created_at.toISOString(),
      })),
    })),
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }
  if (ctx.portalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Doubt desk access is locked until payment verification is approved." },
      { status: 403 }
    );
  }

  if (await isTasksComingSoonMode()) {
    return NextResponse.json(
      {
        error:
          "Tasks Coming Soon Mode is enabled. Doubt Desk is temporarily unavailable.",
        tasksComingSoonMode: true,
      },
      { status: 403, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  let storedScreenshotUrl: string | null = null;

  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Request must use multipart/form-data." },
        { status: 400 }
      );
    }
    const title = String(formData.get("title") ?? "").trim();
    const moduleName = String(formData.get("moduleName") ?? "").trim() || null;
    const assignmentId = String(formData.get("assignmentId") ?? "").trim() || null;
    const description = String(formData.get("description") ?? "").trim();
    const screenshotEntry = formData.get("screenshot");

    if (title.length < 4 || title.length > 140) {
      return NextResponse.json(
        { error: "Doubt title must be between 4 and 140 characters." },
        { status: 400 }
      );
    }

    if (description.length < 10 || description.length > 3000) {
      return NextResponse.json(
        { error: "Please provide a detailed doubt description (10–3000 characters)." },
        { status: 400 }
      );
    }

    if (assignmentId) {
      const legacyFallbackCycle = !ctx.student.cycle_id
        ? await db.registrationCycle.findFirst({
            where: { cycle_number: 1 },
            select: { id: true },
          })
        : null;

      const validAssignment = await db.assignment.findFirst({
        where: {
          id: assignmentId,
          is_published: true,
          ...buildBatchVisibilityWhere(
            ctx.student.cycle_id,
            legacyFallbackCycle?.id ?? null
          ),
        },
        select: { id: true },
      });
      if (!validAssignment) {
        return NextResponse.json(
          { error: "Selected assignment does not belong to your batch." },
          { status: 404 }
        );
      }
    }

    if (screenshotEntry instanceof File && screenshotEntry.size > 0) {
      if (screenshotEntry.size > MAX_SCREENSHOT_BYTES) {
        return NextResponse.json(
          { error: "Doubt screenshot size must not exceed 5 MB." },
          { status: 400 }
        );
      }

      const buf = Buffer.from(await screenshotEntry.arrayBuffer());
      const sig = detectImageSignature(buf);
      if (!sig) {
        return NextResponse.json(
          { error: INVALID_SCREENSHOT_FORMAT_ERROR },
          { status: 400 }
        );
      }

      storedScreenshotUrl = await storeDoubtScreenshot(buf, sig);
    }

    const doubt = await db.mentorDoubt.create({
      data: {
        student_id: ctx.student.id,
        cycle_id: ctx.student.cycle_id ?? null,
        assignment_id: assignmentId,
        module_name: moduleName,
        title,
        description,
        screenshot_url: storedScreenshotUrl,
        status: "PENDING",
      },
      include: {
        assignment: { select: { id: true, title: true } },
        replies: true,
      },
    });

    return NextResponse.json(
      {
        doubt: {
          id: doubt.id,
          title: doubt.title,
          module_name: doubt.module_name,
          assignment_id: doubt.assignment_id,
          assignment_title: doubt.assignment?.title ?? null,
          description: doubt.description,
          has_screenshot: Boolean(doubt.screenshot_url),
          screenshot_api_url: doubt.screenshot_url
            ? `/api/student/doubts/${doubt.id}/image`
            : null,
          status: doubt.status,
          resolved_at: null,
          created_at: doubt.created_at.toISOString(),
          updated_at: doubt.updated_at.toISOString(),
          replies: [],
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (storedScreenshotUrl) {
      await deletePaymentScreenshot(storedScreenshotUrl);
    }
    console.error("Student doubt submission error:", error);
    return NextResponse.json(
      { error: "Unable to submit doubt right now." },
      { status: 500 }
    );
  }
}
