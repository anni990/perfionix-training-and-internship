import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { fetchResumeBuffer } from "@/lib/cloudinary";
import { db } from "@/lib/db";

function getResumeContentType(filename: string): {
  contentType: string;
  ext: string;
} {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".pdf") {
    return { contentType: "application/pdf", ext: ".pdf" };
  }
  if (ext === ".doc") {
    return { contentType: "application/msword", ext: ".doc" };
  }
  if (ext === ".docx") {
    return {
      contentType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ext: ".docx",
    };
  }
  return { contentType: "application/octet-stream", ext: ext || ".pdf" };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Student ID is required." }, { status: 400 });
  }

  try {
    const student = await db.student.findUnique({
      where: { id },
      select: {
        student_name: true,
        resume_url: true,
        resume_filename: true,
      },
    });

    if (!student || !student.resume_url) {
      return NextResponse.json(
        { error: "Resume not found for this student." },
        { status: 404 }
      );
    }

    const download = request.nextUrl.searchParams.get("download") === "1";
    const safeSlug =
      student.student_name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "student";

    const fallbackName = student.resume_filename || path.basename(student.resume_url);
    const { contentType, ext } = getResumeContentType(fallbackName);
    const downloadFilename = student.resume_filename || `resume-${safeSlug}${ext}`;

    const buffer = await fetchResumeBuffer(student.resume_url);
    if (!buffer) {
      return NextResponse.json(
        { error: "Unable to retrieve resume from storage." },
        { status: 502 }
      );
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": download
          ? `attachment; filename="${downloadFilename}"`
          : `inline; filename="${downloadFilename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Student resume fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load student resume." },
      { status: 500 }
    );
  }
}
