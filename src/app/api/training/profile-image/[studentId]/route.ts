import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { readLocalProfileImageBuffer } from "@/lib/cloudinary";
import { getStudentAuthContext } from "@/lib/student-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ studentId: string }> }
) {
  const { studentId } = await context.params;
  const filename = request.nextUrl.searchParams.get("file")?.trim() || "";
  if (!studentId || !filename) {
    return NextResponse.json(
      { error: "Image not found." },
      { status: 404, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const [adminSession, studentCtx] = await Promise.all([
    getAdminSession(),
    getStudentAuthContext(),
  ]);

  const authorized =
    Boolean(adminSession) || Boolean(studentCtx && studentCtx.student.id === studentId);
  if (!authorized) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const fileData = await readLocalProfileImageBuffer(filename);
  if (!fileData) {
    return NextResponse.json(
      { error: "Image not found." },
      { status: 404, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  return new NextResponse(new Uint8Array(fileData.buffer), {
    status: 200,
    headers: {
      ...NO_STORE_CACHE_HEADERS,
      "Content-Type": fileData.contentType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
