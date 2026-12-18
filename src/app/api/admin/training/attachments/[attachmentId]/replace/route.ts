import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import {
  deleteAssignmentDocument,
  storeAssignmentDocument,
} from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { notifyPublishedAssignmentResourcesUpdated } from "@/lib/student-notifications";
import { serializeAttachment } from "@/lib/training-modules";
import {
  detectAssignmentDocumentSignature,
  getMaxAssignmentDocBytes,
  INVALID_ASSIGNMENT_DOC_FORMAT_ERROR,
  validateAssignmentDocumentMeta,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(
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

  let newStorageUrl: string | null = null;
  let newPublicId: string | null = null;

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

    const maxBytes = getMaxAssignmentDocBytes();
    const contentLengthHeader = Number(request.headers.get("content-length") || "0");
    if (contentLengthHeader > maxBytes + 1024 * 1024) {
      const maxMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
      return NextResponse.json(
        { error: `Document file size must not exceed ${maxMb} MB.` },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Unable to read replacement document. Ensure file size and format are valid." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    const fileEntry = formData.get("file");
    const displayNameRaw = formData.get("displayName");
    const descriptionRaw = formData.get("description");

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "Please select a replacement PDF, DOC, or DOCX file." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const metaError = validateAssignmentDocumentMeta(
      {
        size: fileEntry.size,
        type: fileEntry.type,
        name: fileEntry.name,
      },
      maxBytes
    );
    if (metaError) {
      return NextResponse.json(
        { error: metaError },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const signature = detectAssignmentDocumentSignature(buffer, fileEntry.name);
    if (!signature) {
      return NextResponse.json(
        { error: INVALID_ASSIGNMENT_DOC_FORMAT_ERROR },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const nextDisplayName =
      displayNameRaw !== null && String(displayNameRaw).trim()
        ? String(displayNameRaw).trim()
        : existing.display_name;
    const nextDescription =
      descriptionRaw !== null
        ? String(descriptionRaw).trim()
        : existing.description;

    if (nextDisplayName.length < 1 || nextDisplayName.length > 160) {
      return NextResponse.json(
        { error: "Display name must be 1 to 160 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    if (nextDescription.length > 500) {
      return NextResponse.json(
        { error: "Attachment description must not exceed 500 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    // Upload replacement BEFORE mutating DB or deleting original so original stays safe on error
    const stored = await storeAssignmentDocument(buffer, {
      mimeType: signature.mimeType,
      ext: signature.ext,
      originalName: fileEntry.name,
    });
    newStorageUrl = stored.storageUrl;
    newPublicId = stored.publicId;

    const updated = await prisma.assignmentAttachment.update({
      where: { id: attachmentId },
      data: {
        display_name: nextDisplayName,
        description: nextDescription,
        original_filename: stored.sanitizedFilename,
        file_extension: signature.ext,
        mime_type: signature.mimeType,
        file_size_bytes: fileEntry.size,
        storage_url: stored.storageUrl,
        cloudinary_public_id: stored.publicId,
        uploaded_by: session.email,
      },
    });

    // DB update succeeded; clear new-asset rollback guard and delete replaced asset cleanly
    newStorageUrl = null;
    newPublicId = null;

    await deleteAssignmentDocument(
      existing.storage_url,
      existing.cloudinary_public_id
    );

    await notifyPublishedAssignmentResourcesUpdated(
      updated.assignment_id,
      `replace:${updated.id}:${updated.updated_at.getTime()}`
    ).catch((err) => console.warn("Attachment replace notification error:", err));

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
    if (newStorageUrl) {
      await deleteAssignmentDocument(newStorageUrl, newPublicId);
    }
    console.error("Admin replace attachment error:", error);
    return NextResponse.json(
      { error: "Unable to replace assignment document." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
