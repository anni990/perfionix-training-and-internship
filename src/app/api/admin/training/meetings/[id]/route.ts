import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  parseIstDateTimeToUtc,
  validateMeetingUrl,
} from "@/lib/student-portal";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const existing = await prisma.trainingMeeting.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Meeting not found." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const meetingDateIst =
      typeof body?.meetingDateIst === "string" && body.meetingDateIst.trim()
        ? body.meetingDateIst.trim()
        : existing.meeting_date_ist;
    const startTimeIst =
      typeof body?.startTimeIst === "string" && body.startTimeIst.trim()
        ? body.startTimeIst.trim()
        : existing.start_time_ist;
    const endTimeIst =
      typeof body?.endTimeIst === "string" && body.endTimeIst.trim()
        ? body.endTimeIst.trim()
        : existing.end_time_ist;

    const startsAt = parseIstDateTimeToUtc(meetingDateIst, startTimeIst);
    const endsAt = parseIstDateTimeToUtc(meetingDateIst, endTimeIst);
    if (!startsAt || !endsAt || endsAt <= startsAt) {
      return NextResponse.json(
        { error: "Invalid IST date or time range." },
        { status: 400 }
      );
    }

    let nextLink = existing.meeting_link;
    if (typeof body?.meetingLink === "string" && body.meetingLink.trim()) {
      const linkErr = validateMeetingUrl(body.meetingLink);
      if (linkErr) {
        return NextResponse.json({ error: linkErr }, { status: 400 });
      }
      nextLink = body.meetingLink.trim();
    }

    const updated = await prisma.trainingMeeting.update({
      where: { id },
      data: {
        title:
          typeof body?.title === "string" && body.title.trim()
            ? body.title.trim()
            : existing.title,
        topic:
          typeof body?.topic === "string" && body.topic.trim()
            ? body.topic.trim()
            : existing.topic,
        meeting_date_ist: meetingDateIst,
        start_time_ist: startTimeIst,
        end_time_ist: endTimeIst,
        starts_at: startsAt,
        ends_at: endsAt,
        meeting_link: nextLink,
        instructor_name:
          typeof body?.instructorName === "string" && body.instructorName.trim()
            ? body.instructorName.trim()
            : existing.instructor_name,
        is_active:
          typeof body?.isActive === "boolean" ? body.isActive : existing.is_active,
      },
    });

    return NextResponse.json({ meeting: updated });
  } catch (error) {
    console.error("Admin update meeting error:", error);
    return NextResponse.json(
      { error: "Unable to update meeting." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    await prisma.trainingMeeting.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Admin delete meeting error:", error);
    return NextResponse.json(
      { error: "Unable to delete meeting." },
      { status: 500 }
    );
  }
}
