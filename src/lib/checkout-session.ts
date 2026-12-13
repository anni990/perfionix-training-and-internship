import { jwtVerify, SignJWT } from "jose";
import type { NextRequest, NextResponse } from "next/server";

export const CHECKOUT_COOKIE_NAME = "perfionix_checkout";

export interface CheckoutSessionPayload {
  studentId: string;
  orderIds: string[];
}

function getCheckoutSecret(): Uint8Array {
  const secret =
    process.env.ADMIN_JWT_SECRET?.trim() ||
    process.env.CASHFREE_SECRET_KEY?.trim() ||
    "dev-only-perfionix-checkout-secret-change-in-prod";
  return new TextEncoder().encode(secret);
}

export async function signCheckoutSession(
  payload: CheckoutSessionPayload
): Promise<string> {
  return new SignJWT({
    studentId: payload.studentId,
    orderIds: payload.orderIds.slice(-15),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getCheckoutSecret());
}

export async function verifyCheckoutSession(
  token: string
): Promise<CheckoutSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getCheckoutSecret());
    if (typeof payload.studentId !== "string" || !payload.studentId) {
      return null;
    }
    const orderIds = Array.isArray(payload.orderIds)
      ? payload.orderIds.filter((v): v is string => typeof v === "string")
      : [];
    return { studentId: payload.studentId, orderIds };
  } catch {
    return null;
  }
}

export async function getCheckoutSessionFromRequest(
  request: NextRequest
): Promise<CheckoutSessionPayload | null> {
  const token = request.cookies.get(CHECKOUT_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyCheckoutSession(token);
}

export async function attachCheckoutSessionCookie(
  response: NextResponse,
  request: NextRequest,
  studentId: string,
  orderId?: string
): Promise<void> {
  const existing = await getCheckoutSessionFromRequest(request);
  const existingOrderIds =
    existing && existing.studentId === studentId ? existing.orderIds : [];

  const nextOrderIds =
    orderId && !existingOrderIds.includes(orderId)
      ? [...existingOrderIds, orderId]
      : existingOrderIds;

  const token = await signCheckoutSession({
    studentId,
    orderIds: nextOrderIds,
  });

  response.cookies.set(CHECKOUT_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}
