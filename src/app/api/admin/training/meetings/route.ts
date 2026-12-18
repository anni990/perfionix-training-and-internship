import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyEligibleStudentsForMeeting } from "@/lib/student-notifications";
import {
  normalizeTime24Ist,
  parseIstDateTimeToUtc,
  validateMeetingUrl,
} from "@/lib/student-portal";
import {
  revalidateTrainingPaths,
  serializeMeeting,
} from "@/lib/training-modules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  let clientRequestId: string | null = null;

  try {
    const body = await request.json().catch(() => ({}));
    const rawCycleId = String(body?.cycleId ?? "").trim();
    const cycleId = !rawCycleId || rawCycleId === "ALL" ? null : rawCycleId;
    const rawModuleId = String(body?.moduleId ?? "").trim();
    const moduleId =
      !rawModuleId || rawModuleId === "NONE" || rawModuleId === "ALL"
        ? null
        : rawModuleId;
    const rawModuleName = String(body?.moduleName ?? "").trim();
    const title = String(body?.title ?? "").trim();
    const topic = String(body?.topic ?? "").replace(/\r\n/g, "\n").trim();
    const meetingDateIst = String(body?.meetingDateIst ?? "").trim();
    const startTimeIst = normalizeTime24Ist(String(body?.startTimeIst ?? ""));
    const endTimeIst = normalizeTime24Ist(String(body?.endTimeIst ?? ""));
    const meetingLink = String(body?.meetingLink ?? "").trim();
    const instructorName =
      String(body?.instructorName ?? "").trim() || "Perfionix AI Mentor";

    const rawClientRequestId = String(body?.clientRequestId ?? "").trim();
    clientRequestId = rawClientRequestId ? rawClientRequestId.slice(0, 128) : null;

    if (clientRequestId) {
      const existingByRequest = await prisma.trainingMeeting.findUnique({
        where: { client_request_id: clientRequestId },
        include: {
          cycle: { select: { name: true } },
          module: { select: { id: true, name: true } },
        },
      });
      if (existingByRequest) {
        return NextResponse.json(
          { meeting: serializeMeeting(existingByRequest), deduplicated: true },
          { status: 200, headers: NO_STORE_CACHE_HEADERS }
        );
      }
    }

    if (cycleId) {
      const cycleExists = await prisma.registrationCycle.findUnique({
        where: { id: cycleId },
        select: { id: true },
      });
      if (!cycleExists) {
        return NextResponse.json(
          { error: "Selected batch/cycle does not exist." },
          { status: 404, headers: NO_STORE_CACHE_HEADERS }
        );
      }
    }

    let resolvedModuleId: string | null = null;
    let resolvedModuleName = rawModuleName;
    if (moduleId) {
      const foundModule = await prisma.trainingModule.findUnique({
        where: { id: moduleId },
        select: { id: true, name: true },
      });
      if (!foundModule) {
        return NextResponse.json(
          { error: "Selected training module does not exist." },
          { status: 404, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      resolvedModuleId = foundModule.id;
      resolvedModuleName = foundModule.name;
    }

    if (title.length < 3 || title.length > 160) {
      return NextResponse.json(
        { error: "Meeting title must be 3 to 160 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }
    if (topic.length < 3 || topic.length > 4000) {
      return NextResponse.json(
        { error: "Topic / agenda must be between 3 and 4000 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const linkErr = validateMeetingUrl(meetingLink);
    if (linkErr) {
      return NextResponse.json(
        { error: linkErr },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const startsAt = parseIstDateTimeToUtc(meetingDateIst, startTimeIst);
    const endsAt = parseIstDateTimeToUtc(meetingDateIst, endTimeIst);

    if (!startsAt || !endsAt) {
      return NextResponse.json(
        {
          error:
            "Please provide valid IST date (DD/MM/YYYY) and start/end times (12-hour AM/PM IST).",
        },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (startsAt <= new Date()) {
      return NextResponse.json(
        { error: "Meeting start date & time must be in the future (IST)." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (endsAt <= startsAt) {
      return NextResponse.json(
        { error: "End time (IST) must be later than start time (IST)." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const overlapping = await prisma.trainingMeeting.findFirst({
      where: {
        is_active: true,
        is_cancelled: false,
        starts_at: { lt: endsAt },
        ends_at: { gt: startsAt },
        ...(cycleId
          ? { OR: [{ cycle_id: cycleId }, { cycle_id: null }] }
          : {}),
      },
      select: { id: true, title: true },
    });

    if (overlapping) {
      return NextResponse.json(
        {
          error: `Scheduling conflict: "${overlapping.title}" already overlaps this time slot (IST).`,
        },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const meeting = await prisma.trainingMeeting.create({
      data: {
        cycle_id: cycleId,
        module_id: resolvedModuleId,
        module_name: resolvedModuleName,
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
        is_completed: false,
        is_cancelled: false,
        client_request_id: clientRequestId,
        created_by: session.email,
      },
      include: {
        cycle: { select: { name: true } },
        module: { select: { id: true, name: true } },
      },
    });

    await notifyEligibleStudentsForMeeting({
      meeting,
      type: "MEETING_SCHEDULED",
      eventKey: meeting.updated_at.toISOString(),
    });

    revalidateTrainingPaths();

    return NextResponse.json(
      { meeting: serializeMeeting(meeting) },
      { status: 201, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    if (
      clientRequestId &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.trainingMeeting.findUnique({
        where: { client_request_id: clientRequestId },
        include: {
          cycle: { select: { name: true } },
          module: { select: { id: true, name: true } },
        },
      });
      if (existing) {
        return NextResponse.json(
          { meeting: serializeMeeting(existing), deduplicated: true },
          { status: 200, headers: NO_STORE_CACHE_HEADERS }
        );
      }
    }

    console.error("Admin create meeting error:", error);
    return NextResponse.json(
      { error: "Unable to schedule meeting." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
