import { NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import {
  getStudentAuthContext,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST() {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  return NextResponse.json(
    {
      error:
        "Registered email address and mobile number are locked and cannot be modified.",
    },
    { status: 403, headers: NO_STORE_CACHE_HEADERS }
  );
}
