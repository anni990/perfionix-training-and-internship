import { NextRequest, NextResponse } from "next/server";
import type { PaymentStatus, Prisma } from "@prisma/client";
import { getAdminSession } from "@/lib/auth";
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
  const status = params.get("status")?.trim() as PaymentStatus | undefined;

  const where: Prisma.StudentWhereInput = {};
  if (search) {
    where.OR = [
      { student_name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { mobile: { contains: search } },
    ];
  }
  if (college) where.college_name = { contains: college, mode: "insensitive" };
  if (branch) where.branch = branch;
  if (status === ("Success" as PaymentStatus)) {
    where.payments = { some: { status: { in: ["Success", "Verified"] } } };
  } else if (status === ("Failed" as PaymentStatus)) {
    where.payments = { some: { status: { in: ["Failed", "Rejected"] } } };
  } else if (status && ["Pending", "Verified", "Rejected"].includes(status)) {
    where.payments = { some: { status } };
  }

  const students = await prisma.student.findMany({
    where,
    include: {
      payments: {
        orderBy: { created_at: "desc" },
        take: 1,
        select: {
          status: true,
          amount: true,
          cashfree_order_id: true,
          cashfree_payment_id: true,
        },
      },
    },
    orderBy: { created_at: "desc" },
  });

  const headers = [
    "Student Name",
    "College Name",
    "Branch",
    "Mobile Number",
    "Email",
    "LinkedIn URL",
    "GitHub URL",
    "Technical Skills",
    "Resume File",
    "Resume URL",
    "Payment Status",
    "Order ID",
    "Transaction ID",
    "Amount (INR)",
    "Registration Date & Time",
  ];

  const rows = students.map((s) => {
    const latestPayment = s.payments[0];
    return [
      s.student_name,
      s.college_name,
      s.branch,
      s.mobile,
      s.email,
      s.linkedin_url ?? "",
      s.github_url ?? "",
      s.technical_skills.join("; "),
      s.resume_filename ?? "",
      s.resume_url ?? "",
      latestPayment?.status ?? "Pending",
      latestPayment?.cashfree_order_id ?? "",
      latestPayment?.cashfree_payment_id ?? "",
      String(Number(latestPayment?.amount ?? 0)),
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
