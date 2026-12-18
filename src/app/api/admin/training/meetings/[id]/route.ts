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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const { id } = await context.params;
  try {
    const existing = await prisma.trainingMeeting.findUnique({
      where: { id },
      include: {
        cycle: { select: { name: true } },
        module: { select: { id: true, name: true } },
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = typeof body?.action === "string" ? body.action.trim() : "";

    if (action === "mark_completed") {
      if (existing.is_cancelled || !existing.is_active) {
        return NextResponse.json(
          { error: "Cancelled meetings cannot be marked as completed." },
          { status: 409, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      if (existing.is_completed) {
        return NextResponse.json(
          { meeting: serializeMeeting(existing) },
          { headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const completed = await prisma.trainingMeeting.update({
        where: { id },
        data: {
          is_completed: true,
          completed_at: new Date(),
        },
        include: {
          cycle: { select: { name: true } },
          module: { select: { id: true, name: true } },
        },
      });

      revalidateTrainingPaths();
      return NextResponse.json(
        { meeting: serializeMeeting(completed) },
        { headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (action === "cancel") {
      if (existing.is_cancelled) {
        return NextResponse.json(
          { meeting: serializeMeeting(existing) },
          { headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const cancelled = await prisma.trainingMeeting.update({
        where: { id },
        data: {
          is_cancelled: true,
          is_active: false,
          cancelled_at: new Date(),
        },
        include: {
          cycle: { select: { name: true } },
          module: { select: { id: true, name: true } },
        },
      });

      await notifyEligibleStudentsForMeeting({
        meeting: cancelled,
        type: "MEETING_CANCELLED",
        eventKey: cancelled.updated_at.toISOString(),
      });

      revalidateTrainingPaths();
      return NextResponse.json(
        { meeting: serializeMeeting(cancelled) },
        { headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (existing.is_cancelled) {
      return NextResponse.json(
        { error: "Cancelled meetings cannot be edited." },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    let nextCycleId = existing.cycle_id;
    if (body?.cycleId !== undefined) {
      const rawCycleId = String(body.cycleId ?? "").trim();
      nextCycleId = !rawCycleId || rawCycleId === "ALL" ? null : rawCycleId;
      if (nextCycleId) {
        const cycleExists = await prisma.registrationCycle.findUnique({
          where: { id: nextCycleId },
          select: { id: true },
        });
        if (!cycleExists) {
          return NextResponse.json(
            { error: "Selected batch/cycle does not exist." },
            { status: 404, headers: NO_STORE_CACHE_HEADERS }
          );
        }
      }
    }

    let nextModuleId = existing.module_id;
    let nextModuleName = existing.module_name;
    if (body?.moduleId !== undefined) {
      const rawModuleId = String(body.moduleId ?? "").trim();
      if (!rawModuleId || rawModuleId === "NONE" || rawModuleId === "ALL") {
        nextModuleId = null;
        nextModuleName =
          typeof body?.moduleName === "string" ? body.moduleName.trim() : "";
      } else {
        const foundModule = await prisma.trainingModule.findUnique({
          where: { id: rawModuleId },
          select: { id: true, name: true },
        });
        if (!foundModule) {
          return NextResponse.json(
            { error: "Selected training module does not exist." },
            { status: 404, headers: NO_STORE_CACHE_HEADERS }
          );
        }
        nextModuleId = foundModule.id;
        nextModuleName = foundModule.name;
      }
    } else if (typeof body?.moduleName === "string") {
      nextModuleName = body.moduleName.trim();
    }

    const nextTitle =
      body?.title !== undefined ? String(body.title ?? "").trim() : existing.title;
    if (nextTitle.length < 3 || nextTitle.length > 160) {
      return NextResponse.json(
        { error: "Meeting title must be 3 to 160 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const nextTopic =
      body?.topic !== undefined
        ? String(body.topic ?? "").replace(/\r\n/g, "\n").trim()
        : existing.topic;
    if (nextTopic.length < 3 || nextTopic.length > 4000) {
      return NextResponse.json(
        { error: "Topic / agenda must be between 3 and 4000 characters." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const meetingDateIst =
      typeof body?.meetingDateIst === "string" && body.meetingDateIst.trim()
        ? body.meetingDateIst.trim()
        : existing.meeting_date_ist;
    const startTimeIst =
      typeof body?.startTimeIst === "string" && body.startTimeIst.trim()
        ? normalizeTime24Ist(body.startTimeIst)
        : normalizeTime24Ist(existing.start_time_ist);
    const endTimeIst =
      typeof body?.endTimeIst === "string" && body.endTimeIst.trim()
        ? normalizeTime24Ist(body.endTimeIst)
        : normalizeTime24Ist(existing.end_time_ist);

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

    if (endsAt <= startsAt) {
      return NextResponse.json(
        { error: "End time (IST) must be later than start time (IST)." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const scheduleChanged =
      startsAt.getTime() !== existing.starts_at.getTime() ||
      endsAt.getTime() !== existing.ends_at.getTime();

    if (scheduleChanged && startsAt <= new Date()) {
      return NextResponse.json(
        { error: "Meeting start date & time must be in the future (IST)." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    let nextLink = existing.meeting_link;
    if (body?.meetingLink !== undefined) {
      const candidateLink = String(body.meetingLink ?? "").trim();
      const linkErr = validateMeetingUrl(candidateLink);
      if (linkErr) {
        return NextResponse.json(
          { error: linkErr },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      nextLink = candidateLink;
    }

    const nextInstructor =
      body?.instructorName !== undefined
        ? String(body.instructorName ?? "").trim() || "Perfionix AI Mentor"
        : existing.instructor_name;

    const nextIsActive =
      typeof body?.isActive === "boolean" ? body.isActive : existing.is_active;

    if (nextIsActive) {
      const overlapping = await prisma.trainingMeeting.findFirst({
        where: {
          id: { not: id },
          is_active: true,
          is_cancelled: false,
          starts_at: { lt: endsAt },
          ends_at: { gt: startsAt },
          ...(nextCycleId
            ? { OR: [{ cycle_id: nextCycleId }, { cycle_id: null }] }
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
    }

    const updated = await prisma.trainingMeeting.update({
      where: { id },
      data: {
        cycle_id: nextCycleId,
        module_id: nextModuleId,
        module_name: nextModuleName,
        title: nextTitle,
        topic: nextTopic,
        meeting_date_ist: meetingDateIst,
        start_time_ist: startTimeIst,
        end_time_ist: endTimeIst,
        starts_at: startsAt,
        ends_at: endsAt,
        meeting_link: nextLink,
        instructor_name: nextInstructor,
        is_active: nextIsActive,
      },
      include: {
        cycle: { select: { name: true } },
        module: { select: { id: true, name: true } },
      },
    });

    const detailsChanged =
      nextTitle !== existing.title ||
      nextTopic !== existing.topic ||
      nextLink !== existing.meeting_link ||
      nextCycleId !== existing.cycle_id ||
      nextModuleId !== existing.module_id ||
      nextInstructor !== existing.instructor_name;

    if (scheduleChanged) {
      await notifyEligibleStudentsForMeeting({
        meeting: updated,
        type: "MEETING_RESCHEDULED",
        eventKey: updated.updated_at.toISOString(),
      });
    } else if (detailsChanged) {
      await notifyEligibleStudentsForMeeting({
        meeting: updated,
        type: "MEETING_UPDATED",
        eventKey: updated.updated_at.toISOString(),
      });
    }

    revalidateTrainingPaths();

    return NextResponse.json(
      { meeting: serializeMeeting(updated) },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin update meeting error:", error);
    return NextResponse.json(
      { error: "Unable to update meeting." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  const { id } = await context.params;
  try {
    await prisma.trainingMeeting.delete({ where: { id } });
    revalidateTrainingPaths();
    return NextResponse.json({ ok: true }, { headers: NO_STORE_CACHE_HEADERS });
  } catch (error) {
    console.error("Admin delete meeting error:", error);
    return NextResponse.json(
      { error: "Unable to delete meeting." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
