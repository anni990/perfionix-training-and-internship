import { NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { getPublicPaymentGatewayConfig } from "@/lib/payment-gateway";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const config = await getPublicPaymentGatewayConfig();
    return NextResponse.json(config, {
      status: 200,
      headers: NO_STORE_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("Payment gateway config fetch error:", error);
    return NextResponse.json(
      { error: "Unable to verify active payment gateway configuration." },
      { status: 503, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
