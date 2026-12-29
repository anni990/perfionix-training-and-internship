import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { storeAssignmentDocument } from "@/lib/cloudinary";
import {
  detectAssignmentDocumentSignature,
  getMaxAssignmentDocBytes,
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

  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Request must use multipart/form-data." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File) || fileEntry.size <= 0) {
      return NextResponse.json(
        { error: "Please select a PDF file to upload." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const maxBytes = getMaxAssignmentDocBytes();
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
    const sig = detectAssignmentDocumentSignature(buffer, fileEntry.name);
    if (!sig || sig.ext !== "pdf") {
      return NextResponse.json(
        { error: "Only valid PDF files are supported for module resources." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const stored = await storeAssignmentDocument(buffer, {
      mimeType: sig.mimeType,
      ext: "pdf",
      originalName: fileEntry.name,
    });

    return NextResponse.json(
      {
        pdf_url: stored.storageUrl,
        pdf_public_id: stored.publicId,
        pdf_filename: stored.sanitizedFilename,
        pdf_size_bytes: buffer.length,
      },
      { status: 201, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin module PDF upload error:", error);
    return NextResponse.json(
      { error: "Unable to upload PDF right now." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
