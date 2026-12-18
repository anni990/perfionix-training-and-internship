import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import {
  fetchAssignmentDocumentBuffer,
  sanitizeDocumentFilename,
} from "@/lib/cloudinary";
import { isTasksComingSoonMode } from "@/lib/payment-gateway";
import { prisma } from "@/lib/prisma";
import { getStudentAuthContext } from "@/lib/student-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const { attachmentId } = await context.params;
  if (!attachmentId) {
    return NextResponse.json(
      { error: "Attachment ID is required." },
      { status: 400 }
    );
  }

  const [adminSession, studentCtx] = await Promise.all([
    getAdminSession(),
    getStudentAuthContext(),
  ]);

  if (!adminSession && !studentCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const attachment = await prisma.assignmentAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        assignment: {
          select: {
            id: true,
            cycle_id: true,
            is_published: true,
            is_archived: true,
          },
        },
      },
    });

    if (!attachment) {
      return NextResponse.json(
        { error: "Attachment not found." },
        { status: 404 }
      );
    }

    if (!adminSession) {
      if (!studentCtx || studentCtx.portalStatus !== "APPROVED") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (await isTasksComingSoonMode()) {
        return NextResponse.json(
          {
            error:
              "Tasks Coming Soon Mode is enabled. Assignment attachments are temporarily unavailable.",
            tasksComingSoonMode: true,
          },
          { status: 403, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      const parent = attachment.assignment;
      if (!parent || !parent.is_published || parent.is_archived) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (parent.cycle_id && parent.cycle_id !== studentCtx.student.cycle_id) {
        // Check legacy cycle fallback when student has no cycle_id
        if (studentCtx.student.cycle_id) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
        const cycle1 = await prisma.registrationCycle.findFirst({
          where: { cycle_number: 1 },
          select: { id: true },
        });
        if (cycle1?.id !== parent.cycle_id) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }

    const buffer = await fetchAssignmentDocumentBuffer(
      attachment.storage_url,
      attachment.cloudinary_public_id
    );
    if (!buffer) {
      return NextResponse.json(
        { error: "Unable to retrieve document from storage." },
        { status: 502 }
      );
    }

    const download = request.nextUrl.searchParams.get("download") === "1";
    const ext =
      attachment.file_extension === "doc" || attachment.file_extension === "docx"
        ? attachment.file_extension
        : "pdf";
    const baseName = attachment.display_name || path.basename(attachment.original_filename, path.extname(attachment.original_filename));
    const safeFilename = sanitizeDocumentFilename(baseName, ext, "assignment-doc");

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": attachment.mime_type || "application/octet-stream",
        "Content-Disposition": download
          ? `attachment; filename="${safeFilename}"`
          : `inline; filename="${safeFilename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
        Pragma: "no-cache",
      },
    });
  } catch (error) {
    console.error("Assignment attachment fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load assignment document." },
      { status: 500 }
    );
  }
}
