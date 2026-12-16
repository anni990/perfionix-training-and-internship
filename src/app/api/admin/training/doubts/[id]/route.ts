import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Doubt ID required." }, { status: 400 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const replyMessage =
      typeof body?.replyMessage === "string" ? body.replyMessage.trim() : "";
    const status =
      body?.status === "RESOLVED"
        ? "RESOLVED"
        : body?.status === "PENDING"
          ? "PENDING"
          : null;

    const existing = await prisma.mentorDoubt.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Doubt not found." }, { status: 404 });
    }

    if (!replyMessage && !status) {
      return NextResponse.json(
        { error: "Provide a reply message or a status update." },
        { status: 400 }
      );
    }

    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      if (replyMessage) {
        await tx.doubtReply.create({
          data: {
            doubt_id: id,
            author_role: "ADMIN",
            author_name: session.email,
            message: replyMessage.slice(0, 3000),
          },
        });
      }

      const nextStatus = status ?? existing.status;
      return tx.mentorDoubt.update({
        where: { id },
        data: {
          status: nextStatus,
          resolved_at:
            nextStatus === "RESOLVED"
              ? existing.resolved_at ?? now
              : null,
        },
        include: {
          replies: { orderBy: { created_at: "asc" } },
        },
      });
    });

    return NextResponse.json({ doubt: updated });
  } catch (error) {
    console.error("Admin doubt reply error:", error);
    return NextResponse.json(
      { error: "Unable to update mentor doubt." },
      { status: 500 }
    );
  }
}
