import { NextRequest, NextResponse } from "next/server";
import type { ActivePaymentGateway } from "@prisma/client";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getAdminSession } from "@/lib/auth";
import {
  getPaymentGatewaySettings,
  updatePaymentGatewaySettings,
} from "@/lib/payment-gateway";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const settings = await getPaymentGatewaySettings();
    return NextResponse.json(settings, {
      status: 200,
      headers: NO_STORE_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("Admin payment gateway config GET error:", error);
    return NextResponse.json(
      { error: "Failed to load payment gateway settings." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_CACHE_HEADERS }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    let targetGateway: ActivePaymentGateway | null = null;

    if (typeof body?.activePaymentGateway === "string") {
      const normalized = body.activePaymentGateway.trim().toUpperCase();
      if (normalized === "CASHFREE" || normalized === "QR") {
        targetGateway = normalized;
      }
    } else if (typeof body?.enabled === "boolean") {
      targetGateway = body.enabled ? "CASHFREE" : "QR";
    } else if (typeof body?.cashfreeEnabled === "boolean") {
      targetGateway = body.cashfreeEnabled ? "CASHFREE" : "QR";
    }

    if (!targetGateway) {
      return NextResponse.json(
        {
          error:
            "Provide activePaymentGateway ('CASHFREE' or 'QR') or boolean enabled.",
        },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const updated = await updatePaymentGatewaySettings({
      activePaymentGateway: targetGateway,
      updatedBy: session.email,
    });

    return NextResponse.json(updated, {
      status: 200,
      headers: NO_STORE_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("Admin payment gateway config PATCH error:", error);
    return NextResponse.json(
      { error: "Failed to update payment gateway configuration." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
