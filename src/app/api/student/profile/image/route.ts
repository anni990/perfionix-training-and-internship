import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { deleteProfileImage, storeProfileImage } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import {
  getStudentAuthContext,
  sanitizeStudentRecord,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import { revalidateTrainingPaths } from "@/lib/training-modules";
import {
  detectImageSignature,
  getMaxProfileImageBytes,
  INVALID_PROFILE_IMAGE_FORMAT_ERROR,
  validateProfileImageMeta,
} from "@/lib/validation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  try {
    const formData = await request.formData();
    const file = formData.get("image") as File | null;
    const maxBytes = getMaxProfileImageBytes();

    const metaError = validateProfileImageMeta(
      file ? { size: file.size, type: file.type, name: file.name } : null,
      maxBytes
    );
    if (metaError || !file) {
      return NextResponse.json(
        { error: metaError || "Please choose a valid image file." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const signatureMime = detectImageSignature(buffer);
    if (!signatureMime) {
      return NextResponse.json(
        { error: INVALID_PROFILE_IMAGE_FORMAT_ERROR },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const oldPublicId = ctx.student.profile_image_public_id;
    const oldUrl = ctx.student.profile_image_url;

    const stored = await storeProfileImage(buffer, signatureMime, ctx.student.id);
    const now = new Date();

    const updated = await prisma.student.update({
      where: { id: ctx.student.id },
      data: {
        profile_image_url: stored.url,
        profile_image_public_id: stored.publicId,
        profile_image_updated_at: now,
      },
      include: { cycle: true },
    });

    // Clean up previous image strictly after PostgreSQL persistence succeeds
    if (oldPublicId || oldUrl) {
      await deleteProfileImage(oldPublicId, oldUrl);
    }

    revalidateTrainingPaths();

    return NextResponse.json(
      {
        ok: true,
        student: sanitizeStudentRecord(updated),
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Student profile image upload error:", error);
    return NextResponse.json(
      { error: "Unable to upload profile photo. Please try again." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function DELETE() {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  try {
    const oldPublicId = ctx.student.profile_image_public_id;
    const oldUrl = ctx.student.profile_image_url;

    const updated = await prisma.student.update({
      where: { id: ctx.student.id },
      data: {
        profile_image_url: null,
        profile_image_public_id: null,
        profile_image_updated_at: new Date(),
      },
      include: { cycle: true },
    });

    if (oldPublicId || oldUrl) {
      await deleteProfileImage(oldPublicId, oldUrl);
    }

    revalidateTrainingPaths();

    return NextResponse.json(
      {
        ok: true,
        student: sanitizeStudentRecord(updated),
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Student profile image delete error:", error);
    return NextResponse.json(
      { error: "Unable to remove profile photo. Please try again." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
