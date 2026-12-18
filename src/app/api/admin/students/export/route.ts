import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getAdminSession } from "@/lib/auth";
import {
  ALL_FAILED_OR_REJECTED_STATUSES,
  ALL_PENDING_STATUSES,
  FAILED_PAYMENT_STATUSES,
  PENDING_VERIFICATION_STATUSES,
  REJECTED_PAYMENT_STATUSES,
  SUCCESS_PAYMENT_STATUSES,
  VERIFIED_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const search = params.get("search")?.trim();
  const college = params.get("college")?.trim();
  const branch = params.get("branch")?.trim();
  const status = params.get("status")?.trim();
  const channel = params.get("channel")?.trim();

  const where: Prisma.StudentWhereInput = {};
  if (search) {
    where.OR = [
      { registration_id: { contains: search, mode: "insensitive" } },
      { student_name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { mobile: { contains: search } },
    ];
  }
  if (college) where.college_name = { contains: college, mode: "insensitive" };
  if (branch) where.branch = branch;

  const paymentSome: Prisma.PaymentWhereInput = {};
  if (channel === "MANUAL_QR" || channel === "CASHFREE") {
    paymentSome.payment_channel = channel;
  }
  if (status === "PENDING_VERIFICATION") {
    paymentSome.status = { in: PENDING_VERIFICATION_STATUSES };
  } else if (status === "VERIFIED") {
    paymentSome.status = { in: VERIFIED_PAYMENT_STATUSES };
  } else if (status === "REJECTED") {
    paymentSome.status = { in: REJECTED_PAYMENT_STATUSES };
  } else if (status === "FAILED") {
    paymentSome.status = { in: FAILED_PAYMENT_STATUSES };
  } else if (status === "Success" || status === "SUCCESS") {
    paymentSome.status = { in: SUCCESS_PAYMENT_STATUSES };
  } else if (status === "Pending" || status === "PENDING") {
    paymentSome.status = { in: ALL_PENDING_STATUSES };
  } else if (status === "Failed") {
    paymentSome.status = { in: ALL_FAILED_OR_REJECTED_STATUSES };
  }
  if (Object.keys(paymentSome).length > 0) {
    where.payments = { some: paymentSome };
  }

  const students = await prisma.student.findMany({
    where,
    include: {
      payments: {
        orderBy: { created_at: "desc" },
        take: 1,
        select: {
          payment_channel: true,
          status: true,
          amount: true,
          cashfree_order_id: true,
          cashfree_payment_id: true,
          upi_utr: true,
          verified_by: true,
          verified_at: true,
        },
      },
    },
    orderBy: { created_at: "desc" },
  });

  const headers = [
    "Registration ID",
    "Student Name",
    "College Name",
    "Branch",
    "Academic Year",
    "Internship Course",
    "Mobile Number",
    "Email",
    "LinkedIn URL",
    "GitHub URL",
    "Technical Skills",
    "Resume File",
    "Resume URL",
    "Payment Method",
    "Payment Status",
    "Order ID",
    "Transaction ID / UTR",
    "Amount (INR)",
    "Verified By",
    "Verified At",
    "Registration Date & Time",
  ];

  const rows = students.map((s) => {
    const latestPayment = s.payments[0];
    return [
      s.registration_id ?? "Pending Approval",
      s.student_name,
      s.college_name,
      s.branch,
      s.academic_year ?? "",
      s.internship_course ?? "",
      s.mobile,
      s.email,
      s.linkedin_url ?? "",
      s.github_url ?? "",
      s.technical_skills.join("; "),
      s.resume_filename ?? "",
      s.resume_url ?? "",
      latestPayment?.payment_channel ?? "CASHFREE",
      latestPayment?.status ?? "Pending",
      latestPayment?.cashfree_order_id ?? "",
      latestPayment?.upi_utr ?? latestPayment?.cashfree_payment_id ?? "",
      String(Number(latestPayment?.amount ?? 0)),
      latestPayment?.verified_by ?? "",
      latestPayment?.verified_at ? latestPayment.verified_at.toISOString() : "",
      s.created_at.toISOString(),
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="perfionix-registered-students.csv"',
    },
  });
}
