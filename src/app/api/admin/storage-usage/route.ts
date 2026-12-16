import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getStorageUsageReport } from "@/lib/storage-usage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
    const report = await getStorageUsageReport(forceRefresh);
    return NextResponse.json(report);
  } catch (error) {
    console.error("Admin storage usage route error:", error);
    return NextResponse.json(
      { error: "Unable to retrieve storage usage metrics." },
      { status: 500 }
    );
  }
}
