import crypto from "node:crypto";
import { Prisma, type StudentNotificationType } from "@prisma/client";
import {
  formatIsoToIst12HourTime,
  formatIsoToIstDdMmYyyy,
} from "@/lib/ist-time";
import { prisma } from "@/lib/prisma";
import {
  formatIstDateDdMmYyyy,
  formatTimeDisplayIst,
} from "@/lib/student-portal";

export interface AssignmentNotificationTarget {
  id: string;
  cycle_id: string | null;
  title: string;
  module_name: string;
  deadline: Date | null;
  is_published: boolean;
  is_archived: boolean;
}

export async function getEligibleStudentIdsForAssignment(
  cycleId: string | null
): Promise<string[]> {
  const approvedClause = {
    OR: [
      { registration_status: "Confirmed" as const },
      { payments: { some: { verification_status: "APPROVED" as const } } },
    ],
  };

  if (!cycleId) {
    const allEligible = await prisma.student.findMany({
      where: approvedClause,
      select: { id: true },
    });
    return allEligible.map((s) => s.id);
  }

  const targetCycle = await prisma.registrationCycle.findUnique({
    where: { id: cycleId },
    select: { id: true, cycle_number: true },
  });

  const isLegacyDefaultCycle = targetCycle?.cycle_number === 1;

  const eligible = await prisma.student.findMany({
    where: {
      AND: [
        approvedClause,
        isLegacyDefaultCycle
          ? { OR: [{ cycle_id: cycleId }, { cycle_id: null }] }
          : { cycle_id: cycleId },
      ],
    },
    select: { id: true },
  });

  return eligible.map((s) => s.id);
}

type AssignmentBroadcastType =
  | "ASSIGNMENT_PUBLISHED"
  | "ASSIGNMENT_UPDATED"
  | "ASSIGNMENT_DEADLINE_UPDATED"
  | "ASSIGNMENT_ATTACHMENT_UPDATED";

function buildAssignmentNotificationContent(
  assignment: AssignmentNotificationTarget,
  type: AssignmentBroadcastType
): { title: string; message: string } {
  switch (type) {
    case "ASSIGNMENT_PUBLISHED":
      return {
        title: "New Assignment Available",
        message: `A new assignment has been published for ${assignment.module_name}. Complete it before the submission deadline.`,
      };
    case "ASSIGNMENT_UPDATED":
      return {
        title: "Assignment Updated",
        message: `Your assignment ${assignment.title} has been updated. Please review the latest instructions.`,
      };
    case "ASSIGNMENT_DEADLINE_UPDATED": {
      const deadlineLabel = assignment.deadline
        ? `${formatIsoToIstDdMmYyyy(assignment.deadline)}, ${formatIsoToIst12HourTime(assignment.deadline)} IST`
        : "Open (No Deadline)";
      return {
        title: "Assignment Deadline Updated",
        message: `The submission deadline for ${assignment.title} has been changed to ${deadlineLabel}.`,
      };
    }
    case "ASSIGNMENT_ATTACHMENT_UPDATED":
      return {
        title: "Assignment Resources Updated",
        message: `New or updated documents are available for ${assignment.title}.`,
      };
  }
}

export async function notifyEligibleStudentsForAssignment(params: {
  assignment: AssignmentNotificationTarget;
  type: AssignmentBroadcastType;
  eventKey: string;
}): Promise<number> {
  const { assignment, type, eventKey } = params;

  // Do not generate notifications for unpublished or archived assignments
  if (!assignment.is_published || assignment.is_archived) {
    return 0;
  }

  const studentIds = await getEligibleStudentIdsForAssignment(assignment.cycle_id);
  if (studentIds.length === 0) return 0;

  const { title, message } = buildAssignmentNotificationContent(assignment, type);

  const result = await prisma.studentNotification.createMany({
    data: studentIds.map((studentId) => ({
      student_id: studentId,
      assignment_id: assignment.id,
      type,
      title,
      message,
      idempotency_key: `${type}:${assignment.id}:${eventKey}:${studentId}`,
    })),
    skipDuplicates: true,
  });

  return result.count;
}

export async function notifyPublishedAssignmentResourcesUpdated(
  assignmentId: string | null | undefined,
  eventKey: string
): Promise<number> {
  if (!assignmentId) return 0;

  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      cycle_id: true,
      title: true,
      module_name: true,
      deadline: true,
      is_published: true,
      is_archived: true,
    },
  });

  if (!assignment || !assignment.is_published || assignment.is_archived) {
    return 0;
  }

  return notifyEligibleStudentsForAssignment({
    assignment,
    type: "ASSIGNMENT_ATTACHMENT_UPDATED",
    eventKey,
  });
}

export async function notifyStudentSubmissionSuccess(params: {
  studentId: string;
  assignmentId: string;
  assignmentTitle: string;
  submissionKey: string;
}): Promise<void> {
  const { studentId, assignmentId, assignmentTitle, submissionKey } = params;

  await prisma.studentNotification.createMany({
    data: [
      {
        student_id: studentId,
        assignment_id: assignmentId,
        type: "ASSIGNMENT_SUBMISSION_SUCCESS",
        title: "Assignment Submitted Successfully",
        message: `Your submission for ${assignmentTitle} has been received successfully.`,
        idempotency_key: `SUB:${assignmentId}:${studentId}:${submissionKey}`,
      },
    ],
    skipDuplicates: true,
  });
}

export async function notifyStudentAssignmentEvaluated(params: {
  studentId: string;
  assignmentId: string;
  assignmentTitle: string;
  maxMarks: number;
  status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";
  marks: number | null;
  feedback: string | null;
  evaluationKey: string;
}): Promise<void> {
  const {
    studentId,
    assignmentId,
    assignmentTitle,
    maxMarks,
    status,
    marks,
    feedback,
    evaluationKey,
  } = params;

  const title =
    status === "GRADED"
      ? "Assignment Evaluated"
      : status === "NEEDS_REVISION"
        ? "Assignment Revision Requested"
        : "Mentor Feedback Added";

  const marksSummary =
    status === "GRADED" && marks !== null ? ` Score: ${marks}/${maxMarks}.` : "";
  const feedbackSnippet = feedback ? ` Feedback: ${feedback.slice(0, 120)}` : "";
  const message =
    status === "GRADED"
      ? `Your submission for "${assignmentTitle}" has been evaluated.${marksSummary}${feedbackSnippet}`
      : status === "NEEDS_REVISION"
        ? `Your submission for "${assignmentTitle}" requires revision.${feedbackSnippet}`
        : `A mentor updated feedback on your submission for "${assignmentTitle}".${feedbackSnippet}`;

  const idempotencyKey = `EVAL:${assignmentId}:${studentId}:${evaluationKey}`;

  const hasEvalEnum = Boolean(
    (
      Prisma as unknown as {
        StudentNotificationType?: Record<string, string>;
      }
    ).StudentNotificationType?.ASSIGNMENT_EVALUATED
  );

  if (hasEvalEnum) {
    await prisma.studentNotification.createMany({
      data: [
        {
          student_id: studentId,
          assignment_id: assignmentId,
          type: "ASSIGNMENT_EVALUATED",
          title,
          message,
          idempotency_key: idempotencyKey,
        },
      ],
      skipDuplicates: true,
    });
    return;
  }

  const notifId = `cl${crypto.randomBytes(11).toString("hex")}`;
  await prisma.$executeRaw`
    INSERT INTO "StudentNotification" (
      "id",
      "student_id",
      "assignment_id",
      "type",
      "title",
      "message",
      "idempotency_key",
      "is_read",
      "created_at"
    )
    VALUES (
      ${notifId},
      ${studentId},
      ${assignmentId},
      'ASSIGNMENT_EVALUATED'::"StudentNotificationType",
      ${title},
      ${message},
      ${idempotencyKey},
      false,
      NOW()
    )
    ON CONFLICT ("idempotency_key") DO NOTHING
  `;
}

export interface MeetingNotificationTarget {
  id: string;
  cycle_id: string | null;
  title: string;
  meeting_date_ist: string;
  start_time_ist: string;
  end_time_ist: string;
  is_active: boolean;
  is_cancelled: boolean;
}

type MeetingBroadcastType =
  | "MEETING_SCHEDULED"
  | "MEETING_UPDATED"
  | "MEETING_RESCHEDULED"
  | "MEETING_CANCELLED";

function buildMeetingNotificationContent(
  meeting: MeetingNotificationTarget,
  type: MeetingBroadcastType
): { title: string; message: string } {
  const dateDisplay = formatIstDateDdMmYyyy(meeting.meeting_date_ist);
  const startDisplay = formatTimeDisplayIst(meeting.start_time_ist);
  const endDisplay = formatTimeDisplayIst(meeting.end_time_ist);
  const slotLabel = `${dateDisplay} (${startDisplay} – ${endDisplay} IST)`;

  switch (type) {
    case "MEETING_SCHEDULED":
      return {
        title: "New Meeting Scheduled",
        message: `A new training meeting "${meeting.title}" has been scheduled for ${slotLabel}.`,
      };
    case "MEETING_UPDATED":
      return {
        title: "Meeting Updated",
        message: `Meeting details for "${meeting.title}" (${slotLabel}) have been updated.`,
      };
    case "MEETING_RESCHEDULED":
      return {
        title: "Meeting Rescheduled",
        message: `Meeting "${meeting.title}" has been rescheduled to ${slotLabel}.`,
      };
    case "MEETING_CANCELLED":
      return {
        title: "Meeting Cancelled",
        message: `The meeting "${meeting.title}" scheduled for ${slotLabel} has been cancelled.`,
      };
  }
}

export async function notifyEligibleStudentsForMeeting(params: {
  meeting: MeetingNotificationTarget;
  type: MeetingBroadcastType;
  eventKey: string;
}): Promise<number> {
  const { meeting, type, eventKey } = params;

  // Non-cancelled notification types shouldn't notify if meeting is already inactive/cancelled
  if (type !== "MEETING_CANCELLED" && (!meeting.is_active || meeting.is_cancelled)) {
    return 0;
  }

  const studentIds = await getEligibleStudentIdsForAssignment(meeting.cycle_id);
  if (studentIds.length === 0) return 0;

  const { title, message } = buildMeetingNotificationContent(meeting, type);

  const result = await prisma.studentNotification.createMany({
    data: studentIds.map((studentId) => ({
      student_id: studentId,
      meeting_id: meeting.id,
      type,
      title,
      message,
      idempotency_key: `${type}:${meeting.id}:${eventKey}:${studentId}`,
    })),
    skipDuplicates: true,
  });

  return result.count;
}

async function insertDoubtNotificationSafe(params: {
  studentId: string;
  doubtId: string;
  type: "DOUBT_REPLIED" | "DOUBT_RESOLVED";
  title: string;
  message: string;
  idempotencyKey: string;
}): Promise<void> {
  const { studentId, doubtId, type, title, message, idempotencyKey } = params;
  const hasDoubtField = Boolean(
    (
      Prisma as unknown as {
        StudentNotificationScalarFieldEnum?: Record<string, string>;
      }
    ).StudentNotificationScalarFieldEnum?.doubt_id
  );
  const hasDoubtEnum = Boolean(
    (
      Prisma as unknown as {
        StudentNotificationType?: Record<string, string>;
      }
    ).StudentNotificationType?.[type]
  );

  if (hasDoubtField && hasDoubtEnum) {
    await prisma.studentNotification.createMany({
      data: [
        {
          student_id: studentId,
          doubt_id: doubtId,
          type,
          title,
          message,
          idempotency_key: idempotencyKey,
        },
      ],
      skipDuplicates: true,
    });
    return;
  }

  // Fallback for long-lived `next dev` processes holding pre-migration @prisma/client in require.cache
  const notifId = `cl${crypto.randomBytes(11).toString("hex")}`;
  await prisma.$executeRaw`
    INSERT INTO "StudentNotification" (
      "id",
      "student_id",
      "doubt_id",
      "type",
      "title",
      "message",
      "idempotency_key",
      "is_read",
      "created_at"
    )
    VALUES (
      ${notifId},
      ${studentId},
      ${doubtId},
      ${type}::"StudentNotificationType",
      ${title},
      ${message},
      ${idempotencyKey},
      false,
      NOW()
    )
    ON CONFLICT ("idempotency_key") DO NOTHING
  `;
}

export async function notifyStudentDoubtReply(params: {
  studentId: string;
  doubtId: string;
  doubtTitle: string;
  replyId: string;
}): Promise<void> {
  const { studentId, doubtId, doubtTitle, replyId } = params;

  await insertDoubtNotificationSafe({
    studentId,
    doubtId,
    type: "DOUBT_REPLIED",
    title: "Mentor Replied to Your Doubt",
    message: `A mentor replied to your doubt "${doubtTitle}". Open Students Doubts to read the response.`,
    idempotencyKey: `DOUBT_REPLIED:${doubtId}:${replyId}:${studentId}`,
  });
}

export async function notifyStudentDoubtResolved(params: {
  studentId: string;
  doubtId: string;
  doubtTitle: string;
  resolvedKey: string;
}): Promise<void> {
  const { studentId, doubtId, doubtTitle, resolvedKey } = params;

  await insertDoubtNotificationSafe({
    studentId,
    doubtId,
    type: "DOUBT_RESOLVED",
    title: "Doubt Marked as Resolved",
    message: `Your doubt "${doubtTitle}" has been marked as resolved by our mentor team.`,
    idempotencyKey: `DOUBT_RESOLVED:${doubtId}:${resolvedKey}:${studentId}`,
  });
}

export async function listStudentNotificationsSafe(
  studentId: string,
  limit = 40
): Promise<{
  notifications: ReturnType<typeof serializeStudentNotification>[];
  unreadCount: number;
}> {
  const enumObj = (
    Prisma as unknown as {
      StudentNotificationType?: Record<string, string>;
    }
  ).StudentNotificationType;
  const hasAllEnums =
    Boolean(enumObj?.DOUBT_RESOLVED) &&
    Boolean(enumObj?.ASSIGNMENT_EVALUATED) &&
    Boolean(
      (
        Prisma as unknown as {
          StudentNotificationScalarFieldEnum?: Record<string, string>;
        }
      ).StudentNotificationScalarFieldEnum?.doubt_id
    );

  if (hasAllEnums) {
    const [rows, unreadCount] = await Promise.all([
      prisma.studentNotification.findMany({
        where: { student_id: studentId },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: limit,
      }),
      prisma.studentNotification.count({
        where: { student_id: studentId, is_read: false },
      }),
    ]);

    return {
      notifications: rows.map(serializeStudentNotification),
      unreadCount,
    };
  }

  // Fallback for un-restarted `next dev` processes holding older @prisma/client enums
  const [rawRows, countRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        id: string;
        student_id: string;
        assignment_id: string | null;
        meeting_id: string | null;
        doubt_id: string | null;
        type: string;
        title: string;
        message: string;
        is_read: boolean;
        read_at: Date | null;
        created_at: Date;
      }>
    >`
      SELECT
        "id",
        "student_id",
        "assignment_id",
        "meeting_id",
        "doubt_id",
        "type"::text AS "type",
        "title",
        "message",
        "is_read",
        "read_at",
        "created_at"
      FROM "StudentNotification"
      WHERE "student_id" = ${studentId}
      ORDER BY "created_at" DESC, "id" DESC
      LIMIT ${limit}
    `,
    prisma.$queryRaw<Array<{ cnt: number }>>`
      SELECT COUNT(*)::int AS "cnt"
      FROM "StudentNotification"
      WHERE "student_id" = ${studentId} AND "is_read" = false
    `,
  ]);

  return {
    notifications: rawRows.map((row) =>
      serializeStudentNotification({
        ...row,
        type: row.type as StudentNotificationType,
      })
    ),
    unreadCount: Number(countRows[0]?.cnt ?? 0),
  };
}

export function serializeStudentNotification(n: {
  id: string;
  student_id: string;
  assignment_id: string | null;
  meeting_id?: string | null;
  doubt_id?: string | null;
  type: StudentNotificationType;
  title: string;
  message: string;
  is_read: boolean;
  read_at: Date | null;
  created_at: Date;
}) {
  return {
    id: n.id,
    student_id: n.student_id,
    assignment_id: n.assignment_id,
    meeting_id: n.meeting_id ?? null,
    doubt_id: n.doubt_id ?? null,
    type: n.type,
    title: n.title,
    message: n.message,
    is_read: n.is_read,
    read_at: n.read_at?.toISOString() ?? null,
    created_at: n.created_at.toISOString(),
  };
}
