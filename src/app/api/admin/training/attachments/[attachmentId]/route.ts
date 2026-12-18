import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { deleteAssignmentDocument } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { notifyPublishedAssignmentResourcesUpdated } from "@/lib/student-notifications";
import { serializeAttachment } from "@/lib/training-modules";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const { attachmentId } = await context.params;
  if (!attachmentId) {
    return NextResponse.json(
      { error: "Attachment ID is required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const existing = await prisma.assignmentAttachment.findUnique({
      where: { id: attachmentId },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Attachment not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const body = await request.json().catch(() => ({}));
    const displayName =
      body.displayName !== undefined
        ? String(body.displayName ?? "").trim()
        : existing.display_name;
    const description =
      body.description !== undefined
        ? String(body.description ?? "").trim()
        : existing.description;

    if (displayName.length < 1 || displayName.length > 160) {
      return NextResponse.json(
        { error: "Attachment display name must be 1 to 160 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (description.length > 500) {
      return NextResponse.json(
        { error: "Attachment description must not exceed 500 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const updated = await prisma.assignmentAttachment.update({
      where: { id: attachmentId },
      data: {
        display_name: displayName,
        description,
      },
    });

    await notifyPublishedAssignmentResourcesUpdated(
      updated.assignment_id,
      `meta:${updated.id}:${updated.updated_at.getTime()}`
    ).catch((err) => console.warn("Attachment metadata notification error:", err));

    for (const p of ["/admin/training", "/student/dashboard"]) {
      try {
        revalidatePath(p);
      } catch {
        // ignore
      }
    }

    return NextResponse.json(
      { attachment: serializeAttachment(updated) },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin update attachment error:", error);
    return NextResponse.json(
      { error: "Unable to update attachment details." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const { attachmentId } = await context.params;
  if (!attachmentId) {
    return NextResponse.json(
      { error: "Attachment ID is required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const existing = await prisma.assignmentAttachment.findUnique({
      where: { id: attachmentId },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Attachment not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    await prisma.assignmentAttachment.delete({
      where: { id: attachmentId },
    });

    await deleteAssignmentDocument(
      existing.storage_url,
      existing.cloudinary_public_id
    );

    await notifyPublishedAssignmentResourcesUpdated(
      existing.assignment_id,
      `del:${existing.id}:${Date.now()}`
    ).catch((err) => console.warn("Attachment delete notification error:", err));

    for (const p of ["/admin/training", "/student/dashboard"]) {
      try {
        revalidatePath(p);
      } catch {
        // ignore
      }
    }

    return NextResponse.json(
      { deleted: true, id: attachmentId },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin delete attachment error:", error);
    return NextResponse.json(
      { error: "Unable to delete attachment." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
