import { NextRequest, NextResponse } from "next/server";
import {
  revokeCurrentStudentSession,
  STUDENT_COOKIE_NAME,
} from "@/lib/student-auth";

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(STUDENT_COOKIE_NAME)?.value;
    await revokeCurrentStudentSession(token);
  } catch (err) {
    console.warn("Student logout session revocation warning:", err);
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(STUDENT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
