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

  await prisma.adminNotification.upsert({
    where: { idempotency_key: idempotencyKey },
    update: {},
    create: {
      type: "SUBMISSION_RECEIVED",
      title,
      message,
      student_id: studentId,
      assignment_id: assignmentId,
      submission_id: submissionId,
      idempotency_key: idempotencyKey,
    },
  });
}

export async function listAdminNotificationsSafe(limit = 30): Promise<{
  notifications: AdminNotificationRecord[];
  unreadCount: number;
}> {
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

export async function markAdminNotificationReadSafe(notificationId?: string): Promise<void> {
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
}
