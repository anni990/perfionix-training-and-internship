import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import {
  fetchAssignmentDocumentBuffer,
  sanitizeDocumentFilename,
} from "@/lib/cloudinary";
import { db } from "@/lib/db";
import { isTasksComingSoonMode } from "@/lib/payment-gateway";
import { getStudentAuthContext } from "@/lib/student-auth";
import {
  normalizeModuleReferenceMaterials,
  normalizeModuleSubtopics,
} from "@/lib/training-modules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const [adminSession, studentCtx] = await Promise.all([
    getAdminSession(),
    getStudentAuthContext(),
  ]);

  if (!adminSession && !studentCtx) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  if (!adminSession) {
    if (!studentCtx || studentCtx.portalStatus !== "APPROVED") {
      return NextResponse.json(
        { error: "Forbidden" },
        { status: 403, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    if (await isTasksComingSoonMode()) {
      return NextResponse.json(
        { error: "Tasks Coming Soon Mode is active." },
        { status: 403, headers: NO_STORE_CACHE_HEADERS }
      );
    }
  }

  const params = request.nextUrl.searchParams;
  const moduleId = params.get("moduleId")?.trim() || "";
  const kind = params.get("kind")?.trim() || "";
  const resourceId = params.get("resourceId")?.trim() || "";
  const download = params.get("download") === "1";

  if (!moduleId || !resourceId || (kind !== "subtopic" && kind !== "reference")) {
    return NextResponse.json(
      { error: "moduleId, kind, and resourceId are required." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const mod = await db.trainingModule.findUnique({ where: { id: moduleId } });
    if (!mod) {
      return NextResponse.json(
        { error: "Training module not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    let pdfUrl: string | null = null;
    let pdfPublicId: string | null = null;
    let filename = "resource.pdf";

    if (kind === "subtopic") {
      const subtopics = normalizeModuleSubtopics(
        (mod as { subtopics?: unknown }).subtopics
      );
      const found = subtopics.find((s) => s.id === resourceId);
      if (!found || !found.pdf_url) {
        return NextResponse.json(
          { error: "Subtopic PDF not found." },
          { status: 404, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      pdfUrl = found.pdf_url;
      pdfPublicId = found.pdf_public_id;
      filename = found.pdf_filename || `${found.name}.pdf`;
    } else {
      const refs = normalizeModuleReferenceMaterials(
        (mod as { reference_materials?: unknown }).reference_materials
      );
      const found = refs.find((r) => r.id === resourceId && r.type === "PDF");
      if (!found || !found.pdf_url) {
        return NextResponse.json(
          { error: "Reference PDF not found." },
          { status: 404, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      pdfUrl = found.pdf_url;
      pdfPublicId = found.pdf_public_id;
      filename = found.pdf_filename || `${found.title}.pdf`;
    }

    const buffer = await fetchAssignmentDocumentBuffer(pdfUrl, pdfPublicId);
    if (!buffer) {
      return NextResponse.json(
        { error: "PDF file could not be retrieved from storage." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const safeName = sanitizeDocumentFilename(
      path.basename(filename),
      "pdf",
      "resource"
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        ...NO_STORE_CACHE_HEADERS,
      },
    });
  } catch (error) {
    console.error("Module resource PDF fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load PDF resource." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
