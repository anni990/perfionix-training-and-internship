import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { formatDateToIstDisplay, formatIsoToIstInputValue, parseIstInputToDate } from "@/lib/ist-time";
import { db } from "@/lib/db";
import {
  getEffectivePricingConfig,
  updatePricingConfig,
  validatePricingInput,
} from "@/lib/pricing";
import {
  buildPublicRegistrationStatus,
  countOccupiedSeatsInCycle,
  reconcileCycleStateTx,
  runCycleTransaction,
} from "@/lib/registration-cycles";

export const dynamic = "force-dynamic";

async function loadAdminRegistrationPayload(selectedCycleId?: string | null) {
  const now = new Date();
  const activeSnapshot = await runCycleTransaction((tx) =>
    reconcileCycleStateTx(tx, now)
  );
  const activeStatus = buildPublicRegistrationStatus(activeSnapshot);

  const cycles = await db.registrationCycle.findMany({
    orderBy: { cycle_number: "desc" },
    include: {
      _count: {
        select: { students: true },
      },
    },
  });

  const cycleSummaries = await Promise.all(
    cycles.map(async (cycle) => {
      const counts = await countOccupiedSeatsInCycle(db, cycle.id, now);
      return {
        id: cycle.id,
        cycle_number: cycle.cycle_number,
        name: cycle.name,
        max_limit: cycle.max_limit,
        is_open: cycle.is_open,
        manually_closed: cycle.manually_closed,
        next_open_at: cycle.next_open_at ? cycle.next_open_at.toISOString() : null,
        next_open_at_ist: formatDateToIstDisplay(cycle.next_open_at),
        next_open_at_input: formatIsoToIstInputValue(cycle.next_open_at),
        closed_at: cycle.closed_at ? cycle.closed_at.toISOString() : null,
        created_at: cycle.created_at.toISOString(),
        registered_count: counts.occupiedCount,
        confirmed_count: counts.confirmedCount,
        reserved_count: counts.reservedCount,
        available_seats: Math.max(0, cycle.max_limit - counts.occupiedCount),
        total_records: cycle._count.students,
      };
    })
  );

  const targetCycleId = selectedCycleId || activeStatus.cycleId;
  const cycleStudents = await db.student.findMany({
    where: { cycle_id: targetCycleId },
    select: {
      id: true,
      registration_id: true,
      student_name: true,
      email: true,
      mobile: true,
      college_name: true,
      branch: true,
      internship_course: true,
      registration_status: true,
      seat_reserved_until: true,
      created_at: true,
      payments: {
        orderBy: { created_at: "desc" },
        take: 1,
        select: {
          id: true,
          payment_channel: true,
          status: true,
          amount: true,
          upi_utr: true,
          cashfree_payment_id: true,
        },
      },
    },
    orderBy: { created_at: "asc" },
  });

  const pricing = await getEffectivePricingConfig();

  return {
    activeStatus,
    pricing,
    activeNextOpenInput: formatIsoToIstInputValue(activeStatus.nextOpenAt),
    cycles: cycleSummaries,
    selectedCycleId: targetCycleId,
    cycleStudents: cycleStudents.map((s) => ({
      ...s,
      seat_reserved_until: s.seat_reserved_until
        ? s.seat_reserved_until.toISOString()
        : null,
      created_at: s.created_at.toISOString(),
      payments: s.payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
      })),
    })),
  };
}

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const cycleId = request.nextUrl.searchParams.get("cycleId")?.trim() || null;
    const payload = await loadAdminRegistrationPayload(cycleId);
    return NextResponse.json(payload);
  } catch (error) {
    console.error("Admin registration fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load registration cycle management data." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "update_settings").trim();
    const now = new Date();

    if (action === "update_pricing") {
      const validated = validatePricingInput({
        originalPrice: body?.originalPrice,
        discountedPrice: body?.discountedPrice,
        discountEnabled: body?.discountEnabled,
        marketingLabel: body?.marketingLabel,
      });
      if (!validated.ok) {
        return NextResponse.json({ error: validated.error }, { status: 400 });
      }
      await updatePricingConfig({
        originalPrice: validated.data.originalPrice,
        discountedPrice: validated.data.discountedPrice,
        discountEnabled: validated.data.discountEnabled,
        marketingLabel: validated.data.marketingLabel,
        updatedBy: session.email,
      });
      const payload = await loadAdminRegistrationPayload();
      return NextResponse.json(payload);
    }

    const result = await runCycleTransaction(async (tx) => {
      const snapshot = await reconcileCycleStateTx(tx, now);
      const cycle = snapshot.cycle;

      if (action === "close") {
        let nextOpenAt = cycle.next_open_at;
        if (body?.next_open_at_ist !== undefined) {
          const rawNext = String(body.next_open_at_ist ?? "").trim();
          if (!rawNext) {
            nextOpenAt = null;
          } else {
            const parsed = parseIstInputToDate(rawNext);
            if (!parsed) {
              return {
                error: "Please enter a valid IST date and time.",
                status: 400 as const,
              };
            }
            nextOpenAt = parsed;
          }
        }

        await tx.registrationCycle.update({
          where: { id: cycle.id },
          data: {
            manually_closed: true,
            is_open: false,
            closed_at: cycle.closed_at ?? now,
            next_open_at: nextOpenAt,
          },
        });
        return { ok: true as const };
      }

      if (action === "open") {
        if (snapshot.occupiedCount >= cycle.max_limit) {
          return {
            error: `All ${cycle.max_limit} seats in ${cycle.name} are already occupied. Increase the limit or start a new registration cycle to open registration.`,
            status: 409 as const,
          };
        }

        await tx.registrationCycle.update({
          where: { id: cycle.id },
          data: {
            manually_closed: false,
            is_open: true,
            closed_at: null,
            next_open_at: null,
          },
        });
        return { ok: true as const };
      }

      if (action === "new_cycle") {
        const rawLimit =
          body?.max_limit !== undefined ? Number(body.max_limit) : cycle.max_limit;
        if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 1000) {
          return {
            error: "Maximum registration limit must be an integer between 1 and 1000.",
            status: 400 as const,
          };
        }

        const customName =
          typeof body?.name === "string" ? body.name.trim() : "";
        const nextNum = cycle.cycle_number + 1;
        const cycleName =
          customName || `Batch ${String(nextNum).padStart(2, "0")}`;

        await tx.registrationCycle.updateMany({
          where: { is_open: true },
          data: {
            is_open: false,
            next_open_at: null,
            closed_at: now,
          },
        });

        // Also clear any pending next_open_at on previous latest cycle
        await tx.registrationCycle.update({
          where: { id: cycle.id },
          data: {
            is_open: false,
            next_open_at: null,
            closed_at: cycle.closed_at ?? now,
          },
        });

        const createdCycle = await tx.registrationCycle.create({
          data: {
            cycle_number: nextNum,
            name: cycleName,
            max_limit: rawLimit,
            is_open: true,
            manually_closed: false,
            next_open_at: null,
          },
        });

        return { ok: true as const, createdCycleId: createdCycle.id };
      }

      // Default action: update_settings (max_limit and/or next_open_at_ist)
      let nextLimit = cycle.max_limit;
      if (body?.max_limit !== undefined) {
        const parsedLimit = Number(body.max_limit);
        if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 1000) {
          return {
            error: "Maximum registration limit must be an integer between 1 and 1000.",
            status: 400 as const,
          };
        }
        nextLimit = parsedLimit;
      }

      let nextOpenAt = cycle.next_open_at;
      if (body?.next_open_at_ist !== undefined) {
        const rawNext = String(body.next_open_at_ist ?? "").trim();
        if (!rawNext) {
          nextOpenAt = null;
        } else {
          const parsedDate = parseIstInputToDate(rawNext);
          if (!parsedDate) {
            return {
              error: "Please enter a valid Next Registration Opening Date and Time (IST).",
              status: 400 as const,
            };
          }
          if (parsedDate.getTime() <= now.getTime()) {
            return {
              error:
                "Next registration opening date and time must be in the future (IST).",
              status: 400 as const,
            };
          }
          nextOpenAt = parsedDate;
        }
      }

      const shouldBeOpen =
        !cycle.manually_closed && snapshot.occupiedCount < nextLimit;

      await tx.registrationCycle.update({
        where: { id: cycle.id },
        data: {
          max_limit: nextLimit,
          next_open_at: nextOpenAt,
          is_open: shouldBeOpen,
          closed_at: shouldBeOpen ? null : (cycle.closed_at ?? now),
        },
      });

      return { ok: true as const };
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    const payload = await loadAdminRegistrationPayload(
      "createdCycleId" in result ? result.createdCycleId : undefined
    );
    return NextResponse.json(payload);
  } catch (error) {
    console.error("Update registration cycle error:", error);
    return NextResponse.json(
      { error: "Unable to update registration cycle settings." },
      { status: 500 }
    );
  }
}
