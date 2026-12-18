import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  isSubmissionLate,
  paginateList,
  type SubmissionFilterStatus,
} from "@/lib/submission-helpers";
import { serializeAttachment } from "@/lib/training-modules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function studentEligibleForAssignment(
  studentCycleId: string | null,
  assignmentCycleId: string | null,
  assignmentCycleNumber: number | null | undefined
): boolean {
  if (!assignmentCycleId) return true;
  if (studentCycleId === assignmentCycleId) return true;
  if (!studentCycleId && assignmentCycleNumber === 1) return true;
  return false;
}

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const params = request.nextUrl.searchParams;
    const requestedPage = Number(params.get("page") || "1") || 1;
    const requestedPageSize = Math.min(
      25,
      Math.max(1, Number(params.get("pageSize") || "5") || 5)
    );
    const studentIdFilter = params.get("studentId")?.trim() || "ALL";
    const moduleNameFilter = params.get("moduleName")?.trim() || "ALL";
    const assignmentIdFilter = params.get("assignmentId")?.trim() || "ALL";
    const cycleIdFilter = params.get("cycleId")?.trim() || "ALL";
    const statusFilter = (
      params.get("status")?.trim() || "ALL"
    ).toUpperCase() as SubmissionFilterStatus;
    const search = (params.get("search")?.trim() || "").toLowerCase();

    const hasRegIdField = Boolean(
      (
        Prisma as unknown as {
          StudentScalarFieldEnum?: Record<string, string>;
        }
      ).StudentScalarFieldEnum?.registration_id
    );

    const [cycles, dbModules, assignments, eligibleStudents, rawSubmissions] =
      await Promise.all([
        prisma.registrationCycle.findMany({
          orderBy: { cycle_number: "desc" },
          select: { id: true, name: true, cycle_number: true },
        }),
        prisma.trainingModule.findMany({
          orderBy: [{ sort_order: "asc" }, { name: "asc" }],
          select: { id: true, name: true },
        }),
        prisma.assignment.findMany({
          where: { is_archived: false, is_published: true },
          include: {
            cycle: { select: { id: true, name: true, cycle_number: true } },
            attachments: {
              orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
            },
          },
          orderBy: [{ published_at: "asc" }, { id: "asc" }],
        }),
        prisma.student.findMany({
          where: {
            OR: [
              { registration_status: "Confirmed" },
              { payments: { some: { verification_status: "APPROVED" } } },
            ],
          },
          select: {
            id: true,
            ...(hasRegIdField
              ? { registration_id: true, profile_image_url: true }
              : {}),
            student_name: true,
            email: true,
            cycle_id: true,
            cycle: { select: { id: true, name: true, cycle_number: true } },
            created_at: true,
          },
          orderBy: [{ created_at: "asc" }, { id: "asc" }],
        }),
        prisma.assignmentSubmission.findMany({
          include: {
            assignment: {
              include: {
                cycle: { select: { id: true, name: true, cycle_number: true } },
                attachments: {
                  orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
                },
              },
            },
            student: {
              select: {
                id: true,
                ...(hasRegIdField
                  ? { registration_id: true, profile_image_url: true }
                  : {}),
                student_name: true,
                email: true,
                cycle_id: true,
                cycle: { select: { id: true, name: true, cycle_number: true } },
              },
            },
          },
          orderBy: [{ submitted_at: "desc" }, { updated_at: "desc" }, { id: "desc" }],
        }),
      ]);

    const regIdMap = new Map<
      string,
      { registration_id: string | null; profile_image_url: string | null }
    >();
    if (!hasRegIdField) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          registration_id: string | null;
          profile_image_url: string | null;
        }>
      >`SELECT "id", "registration_id", "profile_image_url" FROM "Student"`;
      for (const r of rows) {
        regIdMap.set(r.id, {
          registration_id: r.registration_id ?? null,
          profile_image_url: r.profile_image_url ?? null,
        });
      }
    }

    const resolveStudentMeta = (s: {
      id: string;
      registration_id?: string | null;
      profile_image_url?: string | null;
    }) => ({
      registration_id:
        s.registration_id ?? regIdMap.get(s.id)?.registration_id ?? null,
      profile_image_url:
        s.profile_image_url ?? regIdMap.get(s.id)?.profile_image_url ?? null,
    });

    const submittedPairSet = new Set<string>();

    const allSubmissionRecords = rawSubmissions.map((s) => {
      submittedPairSet.add(`${s.assignment_id}::${s.student_id}`);
      const stuMeta = resolveStudentMeta(s.student);
      const late = isSubmissionLate(s.submitted_at, s.assignment.deadline);
      return {
        id: s.id,
        is_missing: false as const,
        assignment_id: s.assignment_id,
        assignment_title: s.assignment.title,
        assignment_description: s.assignment.description,
        module_name: s.assignment.module_name,
        max_marks: s.assignment.max_marks,
        deadline: s.assignment.deadline?.toISOString() ?? null,
        attachments: s.assignment.attachments.map(serializeAttachment),
        cycle_id: s.assignment.cycle_id ?? s.student.cycle_id ?? null,
        cycle_name:
          s.assignment.cycle?.name ??
          s.student.cycle?.name ??
          "All Batches (Global)",
        student_id: s.student.id,
        student_registration_id: stuMeta.registration_id,
        student_name: s.student.student_name,
        student_email: s.student.email,
        student_profile_image_url: stuMeta.profile_image_url,
        student_cycle_id: s.student.cycle_id ?? null,
        github_url: s.github_url,
        branch_name: s.branch_name,
        note: s.note,
        status: s.status as "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION",
        marks: s.marks,
        feedback: s.feedback,
        graded_by: s.graded_by,
        is_late: late,
        submitted_at: s.submitted_at.toISOString(),
        updated_at: s.updated_at.toISOString(),
        graded_at: s.graded_at?.toISOString() ?? null,
      };
    });

    type SubmissionListEntry =
      | (typeof allSubmissionRecords)[number]
      | {
          id: string;
          is_missing: true;
          assignment_id: string;
          assignment_title: string;
          assignment_description: string;
          module_name: string;
          max_marks: number;
          deadline: string | null;
          attachments: ReturnType<typeof serializeAttachment>[];
          cycle_id: string | null;
          cycle_name: string;
          student_id: string;
          student_registration_id: string | null;
          student_name: string;
          student_email: string;
          student_profile_image_url: string | null;
          student_cycle_id: string | null;
          github_url: null;
          branch_name: null;
          note: null;
          status: "NOT_SUBMITTED";
          marks: null;
          feedback: null;
          graded_by: null;
          is_late: boolean;
          submitted_at: null;
          updated_at: null;
          graded_at: null;
        };

    // Derive missing (Not Submitted) student-assignment pairs accurately
    const notSubmittedRecords: Array<
      Extract<SubmissionListEntry, { is_missing: true }>
    > = [];
    const nowMs = Date.now();
    for (const assignment of assignments) {
      for (const stu of eligibleStudents) {
        if (
          !studentEligibleForAssignment(
            stu.cycle_id,
            assignment.cycle_id,
            assignment.cycle?.cycle_number
          )
        ) {
          continue;
        }
        if (submittedPairSet.has(`${assignment.id}::${stu.id}`)) {
          continue;
        }
        const stuMeta = resolveStudentMeta(stu);
        const deadlinePassed = Boolean(
          assignment.deadline && assignment.deadline.getTime() < nowMs
        );
        notSubmittedRecords.push({
          id: `not-sub:${assignment.id}:${stu.id}`,
          is_missing: true,
          assignment_id: assignment.id,
          assignment_title: assignment.title,
          assignment_description: assignment.description,
          module_name: assignment.module_name,
          max_marks: assignment.max_marks,
          deadline: assignment.deadline?.toISOString() ?? null,
          attachments: assignment.attachments.map(serializeAttachment),
          cycle_id: assignment.cycle_id ?? stu.cycle_id ?? null,
          cycle_name:
            stu.cycle?.name ?? assignment.cycle?.name ?? "All Batches (Global)",
          student_id: stu.id,
          student_registration_id: stuMeta.registration_id,
          student_name: stu.student_name,
          student_email: stu.email,
          student_profile_image_url: stuMeta.profile_image_url,
          student_cycle_id: stu.cycle_id ?? null,
          github_url: null,
          branch_name: null,
          note: null,
          status: "NOT_SUBMITTED",
          marks: null,
          feedback: null,
          graded_by: null,
          is_late: deadlinePassed,
          submitted_at: null,
          updated_at: null,
          graded_at: null,
        });
      }
    }

    const matchesScope = (item: SubmissionListEntry) => {
      if (
        studentIdFilter &&
        studentIdFilter !== "ALL" &&
        item.student_id !== studentIdFilter
      ) {
        return false;
      }
      if (
        moduleNameFilter &&
        moduleNameFilter !== "ALL" &&
        item.module_name !== moduleNameFilter
      ) {
        return false;
      }
      if (
        assignmentIdFilter &&
        assignmentIdFilter !== "ALL" &&
        item.assignment_id !== assignmentIdFilter
      ) {
        return false;
      }
      if (
        cycleIdFilter &&
        cycleIdFilter !== "ALL" &&
        item.cycle_id !== cycleIdFilter &&
        item.student_cycle_id !== cycleIdFilter
      ) {
        return false;
      }
      if (search) {
        const hay = `${item.student_name} ${item.student_registration_id || ""} ${item.student_email} ${item.assignment_title} ${item.module_name} ${item.cycle_name} ${item.github_url || ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    };

    const scopedSubmitted = allSubmissionRecords.filter(matchesScope);
    const scopedNotSubmitted = notSubmittedRecords.filter(matchesScope);

    const stats = {
      totalSubmissions: scopedSubmitted.length,
      underReview: scopedSubmitted.filter(
        (s) => s.status === "PENDING_REVIEW" || s.status === "NEEDS_REVISION"
      ).length,
      evaluated: scopedSubmitted.filter((s) => s.status === "GRADED").length,
      lateSubmissions: scopedSubmitted.filter((s) => s.is_late).length,
      notSubmitted: scopedNotSubmitted.length,
    };

    let statusFiltered: SubmissionListEntry[];
    if (statusFilter === "NOT_SUBMITTED") {
      statusFiltered = scopedNotSubmitted;
    } else if (statusFilter === "SUBMITTED") {
      statusFiltered = scopedSubmitted;
    } else if (statusFilter === "LATE_SUBMISSION") {
      statusFiltered = scopedSubmitted.filter((s) => s.is_late);
    } else if (statusFilter === "UNDER_REVIEW") {
      statusFiltered = scopedSubmitted.filter(
        (s) => s.status === "PENDING_REVIEW" || s.status === "NEEDS_REVISION"
      );
    } else if (statusFilter === "EVALUATED") {
      statusFiltered = scopedSubmitted.filter((s) => s.status === "GRADED");
    } else {
      // ALL: show all actual submissions first (most recent first)
      statusFiltered = scopedSubmitted;
    }

    const { items, pagination } = paginateList(
      statusFiltered,
      requestedPage,
      requestedPageSize
    );

    // Module-wise summary across selected cycle/student/search scope (without moduleNameFilter so module cards stay navigable)
    const moduleStatsMap = new Map<
      string,
      {
        moduleName: string;
        assignmentsCount: number;
        totalSubmissions: number;
        underReview: number;
        evaluated: number;
        lateSubmissions: number;
        notSubmitted: number;
      }
    >();

    for (const m of dbModules) {
      moduleStatsMap.set(m.name, {
        moduleName: m.name,
        assignmentsCount: 0,
        totalSubmissions: 0,
        underReview: 0,
        evaluated: 0,
        lateSubmissions: 0,
        notSubmitted: 0,
      });
    }
    for (const a of assignments) {
      const entry = moduleStatsMap.get(a.module_name) ?? {
        moduleName: a.module_name,
        assignmentsCount: 0,
        totalSubmissions: 0,
        underReview: 0,
        evaluated: 0,
        lateSubmissions: 0,
        notSubmitted: 0,
      };
      entry.assignmentsCount += 1;
      moduleStatsMap.set(a.module_name, entry);
    }
    for (const s of allSubmissionRecords) {
      if (cycleIdFilter !== "ALL" && s.cycle_id !== cycleIdFilter && s.student_cycle_id !== cycleIdFilter) {
        continue;
      }
      if (studentIdFilter !== "ALL" && s.student_id !== studentIdFilter) {
        continue;
      }
      const entry = moduleStatsMap.get(s.module_name) ?? {
        moduleName: s.module_name,
        assignmentsCount: 0,
        totalSubmissions: 0,
        underReview: 0,
        evaluated: 0,
        lateSubmissions: 0,
        notSubmitted: 0,
      };
      entry.totalSubmissions += 1;
      if (s.status === "GRADED") entry.evaluated += 1;
      else entry.underReview += 1;
      if (s.is_late) entry.lateSubmissions += 1;
      moduleStatsMap.set(s.module_name, entry);
    }
    for (const ns of notSubmittedRecords) {
      if (cycleIdFilter !== "ALL" && ns.cycle_id !== cycleIdFilter && ns.student_cycle_id !== cycleIdFilter) {
        continue;
      }
      if (studentIdFilter !== "ALL" && ns.student_id !== studentIdFilter) {
        continue;
      }
      const entry = moduleStatsMap.get(ns.module_name);
      if (entry) entry.notSubmitted += 1;
    }

    const moduleSummaries = Array.from(moduleStatsMap.values()).filter(
      (m) => m.assignmentsCount > 0 || m.totalSubmissions > 0 || m.notSubmitted > 0
    );

    const subByStudent = new Map<
      string,
      { total: number; evaluated: number; pending: number }
    >();
    for (const s of allSubmissionRecords) {
      const curr = subByStudent.get(s.student_id) ?? {
        total: 0,
        evaluated: 0,
        pending: 0,
      };
      curr.total += 1;
      if (s.status === "GRADED") curr.evaluated += 1;
      else curr.pending += 1;
      subByStudent.set(s.student_id, curr);
    }

    return NextResponse.json(
      {
        stats,
        items,
        pagination,
        moduleSummaries,
        dropdownOptions: {
          students: eligibleStudents.map((stu) => {
            const stuMeta = resolveStudentMeta(stu);
            const counts = subByStudent.get(stu.id) ?? {
              total: 0,
              evaluated: 0,
              pending: 0,
            };
            return {
              id: stu.id,
              registrationId: stuMeta.registration_id ?? stu.id,
              name: stu.student_name,
              email: stu.email,
              cycleId: stu.cycle_id,
              cycleName: stu.cycle?.name ?? "Unassigned",
              totalSubmissions: counts.total,
              evaluatedCount: counts.evaluated,
              pendingCount: counts.pending,
            };
          }),
          modules: Array.from(
            new Set([
              ...dbModules.map((m) => m.name),
              ...assignments.map((a) => a.module_name),
            ])
          ),
          assignments: assignments.map((a) => ({
            id: a.id,
            title: a.title,
            moduleName: a.module_name,
            cycleId: a.cycle_id,
            cycleName: a.cycle?.name ?? "All Batches (Global)",
            maxMarks: a.max_marks,
            deadline: a.deadline?.toISOString() ?? null,
          })),
          batches: cycles.map((c) => ({
            id: c.id,
            name: c.name,
            cycleNumber: c.cycle_number,
          })),
        },
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Admin categorized submissions GET error:", error);
    return NextResponse.json(
      { error: "Unable to load student assignment submissions." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
