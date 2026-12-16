import { NextResponse } from "next/server";
import { getPublicRegistrationStatus } from "@/lib/registration-cycles";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const status = await getPublicRegistrationStatus();
    return NextResponse.json(status, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (error) {
    console.error("Registration status error:", error);
    return NextResponse.json(
      { error: "Unable to load registration seat availability." },
      { status: 500 }
    );
  }
}
