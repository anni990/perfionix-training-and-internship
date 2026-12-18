import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface AdminNotificationRecord {
  id: string;
  type: string;
  title: string;
  message: string;
  student_id: string | null;
  assignment_id: string | null;
  submission_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

function hasAdminNotificationModel(): boolean {
  return Boolean(
    (
      Prisma as unknown as {
        AdminNotificationScalarFieldEnum?: Record<string, string>;
      }
    ).AdminNotificationScalarFieldEnum?.id
  );
}

export async function notifyAdminStudentSubmitted(params: {
  studentId: string;
  studentName: string;
  registrationId?: string | null;
  assignmentId: string;
  assignmentTitle: string;
  submissionId: string;
  submissionKey: string;
  isResubmission?: boolean;
}): Promise<void> {
  const {
    studentId,
    studentName,
    registrationId,
    assignmentId,
    assignmentTitle,
    submissionId,
    submissionKey,
    isResubmission = false,
  } = params;

  const studentTag = registrationId ? `${studentName} (${registrationId})` : studentName;
  const title = isResubmission
    ? "Assignment Resubmission Received"
    : "New Assignment Submission";
  const message = `${studentTag} ${isResubmission ? "updated their submission for" : "submitted"} "${assignmentTitle}".`;
  const idempotencyKey = `ADM_SUB:${submissionId}:${submissionKey}`;

  if (hasAdminNotificationModel()) {
    await prisma.adminNotification.createMany({
      data: [
        {
          type: "SUBMISSION_RECEIVED",
          title,
          message,
          student_id: studentId,
          assignment_id: assignmentId,
          submission_id: submissionId,
          idempotency_key: idempotencyKey,
        },
      ],
      skipDuplicates: true,
    });
    return;
  }

  const notifId = `cl${crypto.randomBytes(11).toString("hex")}`;
  await prisma.$executeRaw`
    INSERT INTO "AdminNotification" (
      "id",
      "type",
      "title",
      "message",
      "student_id",
      "assignment_id",
      "submission_id",
      "idempotency_key",
      "is_read",
      "created_at"
    )
    VALUES (
      ${notifId},
      'SUBMISSION_RECEIVED',
      ${title},
      ${message},
      ${studentId},
      ${assignmentId},
      ${submissionId},
      ${idempotencyKey},
      false,
      NOW()
    )
    ON CONFLICT ("idempotency_key") DO NOTHING
  `;
}

export async function listAdminNotificationsSafe(limit = 30): Promise<{
  notifications: AdminNotificationRecord[];
  unreadCount: number;
}> {
  if (hasAdminNotificationModel()) {
    const [rows, unreadCount] = await Promise.all([
      prisma.adminNotification.findMany({
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: limit,
      }),
      prisma.adminNotification.count({
        where: { is_read: false },
      }),
    ]);
    return {
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        message: r.message,
        student_id: r.student_id,
        assignment_id: r.assignment_id,
        submission_id: r.submission_id,
        is_read: r.is_read,
        read_at: r.read_at?.toISOString() ?? null,
        created_at: r.created_at.toISOString(),
      })),
      unreadCount,
    };
  }

  const [rows, countRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        id: string;
        type: string;
        title: string;
        message: string;
        student_id: string | null;
        assignment_id: string | null;
        submission_id: string | null;
        is_read: boolean;
        read_at: Date | null;
        created_at: Date;
      }>
    >`
      SELECT "id", "type", "title", "message", "student_id", "assignment_id", "submission_id", "is_read", "read_at", "created_at"
      FROM "AdminNotification"
      ORDER BY "created_at" DESC, "id" DESC
      LIMIT ${limit}
    `,
    prisma.$queryRaw<Array<{ cnt: number }>>`
      SELECT COUNT(*)::int AS "cnt"
      FROM "AdminNotification"
      WHERE "is_read" = false
    `,
  ]);

  return {
    notifications: rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      message: r.message,
      student_id: r.student_id,
      assignment_id: r.assignment_id,
      submission_id: r.submission_id,
      is_read: r.is_read,
      read_at: r.read_at?.toISOString() ?? null,
      created_at: r.created_at.toISOString(),
    })),
    unreadCount: Number(countRows[0]?.cnt ?? 0),
  };
}

export async function markAdminNotificationReadSafe(notificationId?: string): Promise<void> {
  if (hasAdminNotificationModel()) {
    if (notificationId) {
      await prisma.adminNotification.updateMany({
        where: { id: notificationId, is_read: false },
        data: { is_read: true, read_at: new Date() },
      });
    } else {
      await prisma.adminNotification.updateMany({
        where: { is_read: false },
        data: { is_read: true, read_at: new Date() },
      });
    }
    return;
  }

  if (notificationId) {
    await prisma.$executeRaw`
      UPDATE "AdminNotification"
      SET "is_read" = true, "read_at" = NOW()
      WHERE "id" = ${notificationId} AND "is_read" = false
    `;
  } else {
    await prisma.$executeRaw`
      UPDATE "AdminNotification"
      SET "is_read" = true, "read_at" = NOW()
      WHERE "is_read" = false
    `;
  }
}
