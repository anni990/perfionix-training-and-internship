import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, verifyAdminToken } from "@/lib/auth";
import { STUDENT_COOKIE_NAME, verifyStudentToken } from "@/lib/student-jwt";

const PUBLIC_STUDENT_ROUTES = new Set([
  "/student/login",
  "/student/activate",
  "/api/student/login",
  "/api/student/logout",
  "/api/student/activate",
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isAdminPage = pathname.startsWith("/admin");
  const isAdminApi = pathname.startsWith("/api/admin");

  if (isAdminPage || isAdminApi) {
    // Allow login route and login API publicly
    if (pathname === "/admin/login" || pathname === "/api/admin/login") {
      return NextResponse.next();
    }

    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const session = token ? await verifyAdminToken(token) : null;

    if (!session) {
      if (isAdminApi) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
  }

  const isStudentPage = pathname.startsWith("/student");
  const isStudentApi = pathname.startsWith("/api/student");

  if (isStudentPage || isStudentApi) {
    if (PUBLIC_STUDENT_ROUTES.has(pathname)) {
      return NextResponse.next();
    }

    const token = request.cookies.get(STUDENT_COOKIE_NAME)?.value;
    const session = token ? await verifyStudentToken(token) : null;

    if (!session && /^\/api\/student\/doubts\/[^/]+\/image$/.test(pathname)) {
      const adminToken = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
      const adminSession = adminToken ? await verifyAdminToken(adminToken) : null;
      if (adminSession) {
        return NextResponse.next();
      }
    }

    if (!session) {
      if (isStudentApi) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const loginUrl = new URL("/student/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/student/:path*", "/api/student/:path*"],
};
