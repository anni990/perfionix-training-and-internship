import { SignJWT, jwtVerify } from "jose";

export const STUDENT_COOKIE_NAME = "perfionix_student_session";

export interface StudentJwtPayload {
  sub: string;
  email: string;
  jti: string;
  role: "STUDENT";
}

async function getStudentSecretKey(): Promise<Uint8Array> {
  const explicitSecret = process.env.STUDENT_JWT_SECRET;
  if (explicitSecret && explicitSecret.length >= 16) {
    return new TextEncoder().encode(explicitSecret);
  }

  const adminSecret = process.env.ADMIN_JWT_SECRET;
  if (adminSecret && adminSecret.length >= 16) {
    // Domain-separated key derivation via Web Crypto (works cleanly in both Edge & Node runtimes)
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(adminSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sig = await crypto.subtle.sign(
      "HMAC",
      keyMaterial,
      enc.encode("perfionix-student-portal-secret-v1")
    );
    return new Uint8Array(sig);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "STUDENT_JWT_SECRET (or ADMIN_JWT_SECRET) must be set in production."
    );
  }

  return new TextEncoder().encode("dev-only-student-insecure-secret-change-env");
}

export async function signStudentToken(input: {
  studentId: string;
  email: string;
  jti: string;
  rememberMe: boolean;
}): Promise<string> {
  const key = await getStudentSecretKey();
  return new SignJWT({
    email: input.email,
    role: "STUDENT",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(input.studentId)
    .setJti(input.jti)
    .setIssuedAt()
    .setExpirationTime(input.rememberMe ? "30d" : "24h")
    .sign(key);
}

export async function verifyStudentToken(
  token: string
): Promise<StudentJwtPayload | null> {
  try {
    const key = await getStudentSecretKey();
    const { payload } = await jwtVerify(token, key);
    if (
      payload.role !== "STUDENT" ||
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.jti !== "string"
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      email: payload.email,
      jti: payload.jti,
      role: "STUDENT",
    };
  } catch {
    return null;
  }
}
