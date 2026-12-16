import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  parseIstDateTimeToUtc,
  validateMeetingUrl,
} from "@/lib/student-portal";

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawCycleId = String(body?.cycleId ?? "").trim();
    const cycleId = !rawCycleId || rawCycleId === "ALL" ? null : rawCycleId;
    const title = String(body?.title ?? "").trim();
    const topic = String(body?.topic ?? "").trim();
    const meetingDateIst = String(body?.meetingDateIst ?? "").trim();
    const startTimeIst = String(body?.startTimeIst ?? "").trim();
    const endTimeIst = String(body?.endTimeIst ?? "").trim();
    const meetingLink = String(body?.meetingLink ?? "").trim();
    const instructorName =
      String(body?.instructorName ?? "").trim() || "Perfionix AI Mentor";

    if (cycleId) {
      const cycleExists = await prisma.registrationCycle.findUnique({
        where: { id: cycleId },
        select: { id: true },
      });
      if (!cycleExists) {
        return NextResponse.json(
          { error: "Selected batch/cycle does not exist." },
          { status: 404 }
        );
      }
    }

    if (title.length < 3 || title.length > 160) {
      return NextResponse.json(
        { error: "Meeting title must be 3 to 160 characters." },
        { status: 400 }
      );
    }
    if (topic.length < 3) {
      return NextResponse.json(
        { error: "Topic is required." },
        { status: 400 }
      );
    }

    const linkErr = validateMeetingUrl(meetingLink);
    if (linkErr) {
      return NextResponse.json({ error: linkErr }, { status: 400 });
    }

    const startsAt = parseIstDateTimeToUtc(meetingDateIst, startTimeIst);
    const endsAt = parseIstDateTimeToUtc(meetingDateIst, endTimeIst);

    if (!startsAt || !endsAt) {
      return NextResponse.json(
        {
          error:
            "Please provide valid IST date (YYYY-MM-DD) and start/end times (e.g. 19:00 or 07:00 PM).",
        },
        { status: 400 }
      );
    }

    if (endsAt <= startsAt) {
      return NextResponse.json(
        { error: "End time (IST) must be after start time (IST)." },
        { status: 400 }
      );
    }

    const meeting = await prisma.trainingMeeting.create({
      data: {
        cycle_id: cycleId,
        title,
        topic,
        meeting_date_ist: meetingDateIst,
        start_time_ist: startTimeIst,
        end_time_ist: endTimeIst,
        starts_at: startsAt,
        ends_at: endsAt,
        meeting_link: meetingLink,
        instructor_name: instructorName,
        is_active: true,
        created_by: session.email,
      },
    });

    return NextResponse.json({ meeting }, { status: 201 });
  } catch (error) {
    console.error("Admin create meeting error:", error);
    return NextResponse.json(
      { error: "Unable to create training meeting." },
      { status: 500 }
    );
  }
}
