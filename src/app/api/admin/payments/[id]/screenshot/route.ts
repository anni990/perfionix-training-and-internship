import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { fetchPaymentScreenshotBuffer } from "@/lib/cloudinary";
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
          select: { id: true, student_name: true },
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
    const safeSlug =
      payment.student.student_name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "student";

    const fetched = await fetchPaymentScreenshotBuffer(payment.screenshot_url);
    if (!fetched) {
      return NextResponse.json(
        { error: "Unable to retrieve screenshot from storage." },
        { status: 502 }
      );
    }

    const downloadFilename = `payment-${safeSlug}-${payment.student.id}${fetched.ext}`;

    return new NextResponse(new Uint8Array(fetched.buffer), {
      status: 200,
      headers: {
        "Content-Type": fetched.contentType,
        "Content-Disposition": download
          ? `attachment; filename="${downloadFilename}"`
          : `inline; filename="${downloadFilename}"`,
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
