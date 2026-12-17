import { jwtVerify, SignJWT } from "jose";
import type { NextRequest, NextResponse } from "next/server";

export const CHECKOUT_COOKIE_NAME = "perfionix_checkout";

export interface CheckoutSessionPayload {
  checkoutId?: string;
  studentId?: string;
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
    ...(payload.checkoutId ? { checkoutId: payload.checkoutId } : {}),
    ...(payload.studentId ? { studentId: payload.studentId } : {}),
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
    const checkoutId =
      typeof payload.checkoutId === "string" && payload.checkoutId
        ? payload.checkoutId
        : undefined;
    const studentId =
      typeof payload.studentId === "string" && payload.studentId
        ? payload.studentId
        : undefined;

    if (!checkoutId && !studentId) {
      return null;
    }

    const orderIds = Array.isArray(payload.orderIds)
      ? payload.orderIds.filter((v): v is string => typeof v === "string")
      : [];
    return { checkoutId, studentId, orderIds };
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
  ids: string | { checkoutId?: string; studentId?: string },
  orderId?: string
): Promise<void> {
  const resolved = typeof ids === "string" ? { studentId: ids } : ids;
  const existing = await getCheckoutSessionFromRequest(request);

  const sameOwner =
    existing &&
    ((resolved.checkoutId && existing.checkoutId === resolved.checkoutId) ||
      (resolved.studentId && existing.studentId === resolved.studentId));

  const existingOrderIds = sameOwner ? existing.orderIds : [];

  const nextOrderIds =
    orderId && !existingOrderIds.includes(orderId)
      ? [...existingOrderIds, orderId]
      : existingOrderIds;

  const token = await signCheckoutSession({
    checkoutId: resolved.checkoutId ?? existing?.checkoutId,
    studentId: resolved.studentId ?? existing?.studentId,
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
