import { NextResponse } from "next/server";
import { getServerAppVersion, NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getPublicPaymentGatewayConfig } from "@/lib/payment-gateway";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const version = getServerAppVersion();
  try {
    const gateway = await getPublicPaymentGatewayConfig();
    return NextResponse.json(
      {
        version,
        activePaymentGateway: gateway.activePaymentGateway,
        configVersion: gateway.configVersion,
        updatedAt: gateway.updatedAt,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      {
        version,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
