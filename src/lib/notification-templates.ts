import type {
  NotificationDeliveryStatus,
  NotificationEventType,
  Prisma,
} from "@prisma/client";

export interface PaymentNotificationInput {
  studentId: string;
  registrationId?: string | null;
  paymentId: string;
  studentName: string;
  studentEmail: string;
  courseName: string;
  amount: number;
  verificationStatus: "APPROVED" | "REJECTED";
  rejectionReason?: string | null;
  loginUrl: string;
}

export interface BuiltNotificationEvent {
  student_id: string;
  payment_id: string;
  event_type: NotificationEventType;
  status: NotificationDeliveryStatus;
  recipient_email: string;
  subject: string;
  html_body: string;
  text_body: string;
  payload: Prisma.InputJsonValue;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPaymentVerificationNotificationEvent(
  input: PaymentNotificationInput
): BuiltNotificationEvent {
  const course = input.courseName || "AI/ML";
  const displayRegId = input.registrationId || input.studentId;
  const safeName = escapeHtml(input.studentName);
  const safeRegId = escapeHtml(displayRegId);
  const safeCourse = escapeHtml(course);
  const safeLoginUrl = escapeHtml(input.loginUrl);

  if (input.verificationStatus === "APPROVED") {
    const subject = `Perfionix AI — Payment Verified & Enrollment Approved (${displayRegId})`;
    const textBody = [
      `Hello ${input.studentName},`,
      "",
      `Your payment verification for the Perfionix AI Training Program (${course}) is APPROVED.`,
      `Registration ID: ${displayRegId}`,
      `Verified Amount: INR ${input.amount}`,
      `Verification Status: APPROVED`,
      "",
      `Sign in to your Student Dashboard using your registered email and password: ${input.loginUrl}`,
      "",
      "— Perfionix AI Team",
    ].join("\n");

    const htmlBody = [
      `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827">`,
      `<h2>Enrollment Approved — Perfionix AI</h2>`,
      `<p>Hello ${safeName},</p>`,
      `<p>Your payment has been verified and your seat for the <strong>${safeCourse}</strong> track in the Perfionix AI Training Program is now <strong>APPROVED</strong>.</p>`,
      `<ul>`,
      `<li><strong>Registration ID:</strong> ${safeRegId}</li>`,
      `<li><strong>Course:</strong> ${safeCourse}</li>`,
      `<li><strong>Amount Verified:</strong> ₹${escapeHtml(String(input.amount))}</li>`,
      `<li><strong>Status:</strong> APPROVED</li>`,
      `</ul>`,
      `<p>Sign in to access assignments, live training sessions, and mentor doubts: <a href="${safeLoginUrl}">${safeLoginUrl}</a></p>`,
      `<p>— Perfionix AI Team</p>`,
      `</div>`,
    ].join("");

    return {
      student_id: input.studentId,
      payment_id: input.paymentId,
      event_type: "PAYMENT_APPROVED",
      status: "NOT_SENT",
      recipient_email: input.studentEmail,
      subject,
      html_body: htmlBody,
      text_body: textBody,
      payload: {
        studentName: input.studentName,
        studentEmail: input.studentEmail,
        registrationId: displayRegId,
        course,
        amount: input.amount,
        verificationStatus: "APPROVED",
        loginUrl: input.loginUrl,
      },
    };
  }

  const reason =
    input.rejectionReason?.trim() || "Payment verification could not be confirmed.";
  const safeReason = escapeHtml(reason);

  const subject = `Perfionix AI — Action Required: Payment Verification Rejected (${input.studentId})`;
  const textBody = [
    `Hello ${input.studentName},`,
    "",
    `Your payment verification for the Perfionix AI Training Program (${course}) could not be approved.`,
    `Registration ID: ${input.studentId}`,
    `Verification Status: REJECTED`,
    `Reason: ${reason}`,
    "",
    `Please sign in to your Student Portal to review the reason and resubmit your payment proof: ${input.loginUrl}`,
    "",
    "— Perfionix AI Team",
  ].join("\n");

  const htmlBody = [
    `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827">`,
    `<h2>Payment Verification Rejected — Perfionix AI</h2>`,
    `<p>Hello ${safeName},</p>`,
    `<p>Your recent payment submission for the <strong>${safeCourse}</strong> track was marked as <strong>REJECTED</strong>.</p>`,
    `<ul>`,
    `<li><strong>Registration ID:</strong> ${safeRegId}</li>`,
    `<li><strong>Course:</strong> ${safeCourse}</li>`,
    `<li><strong>Reason:</strong> ${safeReason}</li>`,
    `</ul>`,
    `<p>Please sign in to your Student Portal to resubmit payment proof: <a href="${safeLoginUrl}">${safeLoginUrl}</a></p>`,
    `<p>— Perfionix AI Team</p>`,
    `</div>`,
  ].join("");

  return {
    student_id: input.studentId,
    payment_id: input.paymentId,
    event_type: "PAYMENT_REJECTED",
    status: "NOT_SENT",
    recipient_email: input.studentEmail,
    subject,
    html_body: htmlBody,
    text_body: textBody,
    payload: {
      studentName: input.studentName,
      studentEmail: input.studentEmail,
      registrationId: input.studentId,
      course,
      amount: input.amount,
      verificationStatus: "REJECTED",
      rejectionReason: reason,
      loginUrl: input.loginUrl,
    },
  };
}
