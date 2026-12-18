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
import {
  cleanupOrphanedAssignmentAttachments,
  serializeAttachment,
} from "@/lib/training-modules";
import {
  detectAssignmentDocumentSignature,
  getMaxAssignmentDocBytes,
  INVALID_ASSIGNMENT_DOC_FORMAT_ERROR,
  validateAssignmentDocumentMeta,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  let uploadedStorageUrl: string | null = null;
  let uploadedPublicId: string | null = null;

  try {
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
        { error: "Unable to read uploaded document. Ensure file size and format are valid." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    const fileEntry = formData.get("file");
    const assignmentIdRaw = formData.get("assignmentId");
    const displayNameRaw = formData.get("displayName");
    const descriptionRaw = formData.get("description");

    const assignmentId = assignmentIdRaw
      ? String(assignmentIdRaw).trim() || null
      : null;

    if (assignmentId) {
      const exists = await prisma.assignment.findUnique({
        where: { id: assignmentId },
        select: { id: true },
      });
      if (!exists) {
        return NextResponse.json(
          { error: "Target assignment not found." },
          { status: 404, headers: NO_STORE_CACHE_HEADERS }
        );
      }
    }

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "Please select a PDF, DOC, or DOCX file to upload." },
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

    const displayNameInput = displayNameRaw ? String(displayNameRaw).trim() : "";
    const descriptionInput = descriptionRaw ? String(descriptionRaw).trim() : "";

    if (displayNameInput.length > 160) {
      return NextResponse.json(
        { error: "Display name must not exceed 160 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    if (descriptionInput.length > 500) {
      return NextResponse.json(
        { error: "Attachment description must not exceed 500 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const stored = await storeAssignmentDocument(buffer, {
      mimeType: signature.mimeType,
      ext: signature.ext,
      originalName: fileEntry.name,
    });
    uploadedStorageUrl = stored.storageUrl;
    uploadedPublicId = stored.publicId;

    const maxSort = assignmentId
      ? await prisma.assignmentAttachment.aggregate({
          where: { assignment_id: assignmentId },
          _max: { sort_order: true },
        })
      : { _max: { sort_order: -1 } };

    const created = await prisma.assignmentAttachment.create({
      data: {
        assignment_id: assignmentId,
        display_name: displayNameInput || stored.sanitizedFilename,
        description: descriptionInput,
        original_filename: stored.sanitizedFilename,
        file_extension: signature.ext,
        mime_type: signature.mimeType,
        file_size_bytes: fileEntry.size,
        storage_url: stored.storageUrl,
        cloudinary_public_id: stored.publicId,
        uploaded_by: session.email,
        sort_order: (maxSort._max.sort_order ?? -1) + 1,
      },
    });

    // Clear stored reference once safely persisted in DB so catch won't delete it
    uploadedStorageUrl = null;
    uploadedPublicId = null;

    void cleanupOrphanedAssignmentAttachments().catch(() => {});

    if (assignmentId) {
      await notifyPublishedAssignmentResourcesUpdated(
        assignmentId,
        `add:${created.id}:${created.created_at.getTime()}`
      ).catch((err) => console.warn("Attachment add notification error:", err));

      for (const p of ["/admin/training", "/student/dashboard"]) {
        try {
          revalidatePath(p);
        } catch {
          // ignore
        }
      }
    }

    return NextResponse.json(
      { attachment: serializeAttachment(created) },
      { status: 201, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    if (uploadedStorageUrl) {
      await deleteAssignmentDocument(uploadedStorageUrl, uploadedPublicId);
    }
    console.error("Admin upload attachment error:", error);
    return NextResponse.json(
      { error: "Unable to upload assignment document." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
