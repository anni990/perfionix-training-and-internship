import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    return NextResponse.json({ error: "Payment ID is required." }, { status: 400 });
  }

  try {
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        student: {
          select: { student_name: true },
        },
      },
    });

    if (!payment || !payment.screenshot_url) {
      return NextResponse.json(
        { error: "Payment screenshot not found." },
        { status: 404 }
      );
    }

    const download = request.nextUrl.searchParams.get("download") === "1";
    const safeSlug = payment.student.student_name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "student";

    if (payment.screenshot_url.startsWith("/api/admin/screenshots/")) {
      const filename = path.basename(payment.screenshot_url);
      const filePath = path.join(process.cwd(), "storage", "screenshots", filename);
      const buffer = await fs.readFile(filePath);
      const ext = path.extname(filename).toLowerCase();
      const contentType = ext === ".png" ? "image/png" : "image/jpeg";

      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": download
            ? `attachment; filename="payment-${safeSlug}${ext || ".jpg"}"`
            : `inline; filename="payment-${safeSlug}${ext || ".jpg"}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const upstream = await fetch(payment.screenshot_url);
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Unable to retrieve screenshot from storage." },
        { status: 502 }
      );
    }

    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    const ext = contentType.includes("png") ? ".png" : ".jpg";
    const arrayBuffer = await upstream.arrayBuffer();

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": download
          ? `attachment; filename="payment-${safeSlug}${ext}"`
          : `inline; filename="payment-${safeSlug}${ext}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Download screenshot error:", error);
    return NextResponse.json(
      { error: "Unable to load payment screenshot." },
      { status: 500 }
    );
  }
}
