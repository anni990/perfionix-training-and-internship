import crypto from "node:crypto";

export type CashfreeMode = "sandbox" | "production";

export interface CashfreeConfig {
  appId: string;
  secretKey: string;
  apiVersion: string;
  baseUrl: string;
  mode: CashfreeMode;
  appUrl: string;
}

export function getCashfreeConfig(): CashfreeConfig {
  const modeEnv = (process.env.NEXT_PUBLIC_CASHFREE_MODE ?? "sandbox").trim().toLowerCase();
  const mode: CashfreeMode = modeEnv === "production" ? "production" : "sandbox";
  const defaultBaseUrl =
    mode === "production"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";

  const appUrl = (
    process.env.APP_URL?.trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");

  return {
    appId: process.env.CASHFREE_APP_ID?.trim() || "",
    secretKey: process.env.CASHFREE_SECRET_KEY?.trim() || "",
    apiVersion: process.env.CASHFREE_API_VERSION?.trim() || "2023-08-01",
    baseUrl: (process.env.CASHFREE_BASE_URL?.trim() || defaultBaseUrl).replace(
      /\/+$/,
      ""
    ),
    mode,
    appUrl,
  };
}

export function assertCashfreeCredentials(config: CashfreeConfig): void {
  if (
    !config.appId ||
    !config.secretKey ||
    config.appId.startsWith("your-") ||
    config.secretKey.startsWith("your-")
  ) {
    throw new Error(
      "Cashfree API credentials are not configured. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY."
    );
  }

  const isSandboxUrl = config.baseUrl.includes("sandbox.cashfree.com");
  if (isSandboxUrl && config.secretKey.startsWith("cfsk_ma_prod_")) {
    throw new Error(
      "Cashfree environment mismatch: a production secret key (cfsk_ma_prod_*) cannot be used with Sandbox (sandbox.cashfree.com). Use Cashfree Sandbox keys (cfsk_ma_test_*) for testing, or switch CASHFREE_BASE_URL and NEXT_PUBLIC_CASHFREE_MODE to production."
    );
  }
  if (!isSandboxUrl && config.secretKey.startsWith("cfsk_ma_test_")) {
    throw new Error(
      "Cashfree environment mismatch: a sandbox secret key (cfsk_ma_test_*) cannot be used with Production (api.cashfree.com). Use Cashfree Production keys or switch CASHFREE_BASE_URL and NEXT_PUBLIC_CASHFREE_MODE to sandbox."
    );
  }
}

export function getConfiguredProgramFeeInr(): number {
  const raw = Number(
    process.env.PROGRAM_FEE ??
      process.env.PROGRAM_FEE_INR ??
      process.env.NEXT_PUBLIC_PROGRAM_FEE_INR ??
      "499"
  );
  if (!Number.isFinite(raw) || raw <= 0) {
    throw new Error("Invalid server program fee configuration.");
  }
  return Math.round(raw * 100) / 100;
}

export function isCashfreePaymentEnabled(): boolean {
  return (process.env.ENABLE_CASHFREE_PAYMENT ?? "").trim().toLowerCase() === "true";
}

export function isLivePaymentTestMode(): boolean {
  return (process.env.LIVE_PAYMENT_TEST_MODE ?? "").trim().toLowerCase() === "true";
}

export function getCashfreeTestAmountInr(): number {
  const raw = Number(process.env.CASHFREE_TEST_AMOUNT ?? "1");
  if (!Number.isFinite(raw) || raw <= 0) {
    throw new Error("Invalid CASHFREE_TEST_AMOUNT configuration.");
  }
  return Math.round(raw * 100) / 100;
}

export function getEffectiveCheckoutAmount(): {
  amount: number;
  isTestPayment: boolean;
  regularProgramFee: number;
} {
  const regularProgramFee = getConfiguredProgramFeeInr();
  if (isLivePaymentTestMode()) {
    return {
      amount: getCashfreeTestAmountInr(),
      isTestPayment: true,
      regularProgramFee,
    };
  }
  return {
    amount: regularProgramFee,
    isTestPayment: false,
    regularProgramFee,
  };
}

/**
 * Backward-compatible alias returning the authoritative amount to charge on Cashfree.
 */
export function getServerProgramFeeInr(): number {
  return getEffectiveCheckoutAmount().amount;
}

export function isAuthorizedLiveTester(params: {
  studentEmail: string;
  hasAdminSession: boolean;
}): boolean {
  if (params.hasAdminSession) {
    return true;
  }

  const normalizedStudentEmail = params.studentEmail.trim().toLowerCase();
  const configuredList = (
    process.env.LIVE_TEST_AUTHORIZED_EMAILS ??
    process.env.ADMIN_EMAIL ??
    ""
  )
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return configuredList.includes(normalizedStudentEmail);
}

export function generateCashfreeOrderId(): string {
  const rand = crypto.randomBytes(4).toString("hex");
  return `PFX_${Date.now()}_${rand}`;
}

export interface CashfreeCreateOrderResponse {
  cf_order_id?: string;
  order_id: string;
  order_amount: number;
  order_currency: string;
  order_status: string;
  payment_session_id: string;
}

export interface CashfreeOrderDetails {
  order_id: string;
  order_amount: number;
  order_currency: string;
  order_status: string; // PAID | ACTIVE | EXPIRED | TERMINATED
  cf_order_id?: string;
}

export interface CashfreePaymentItem {
  cf_payment_id: string | number;
  order_id?: string;
  payment_status: string; // SUCCESS | FAILED | PENDING | USER_DROPPED | CANCELLED | VOID | NOT_ATTEMPTED
  payment_amount: number;
  payment_currency: string;
  payment_group?: string | null;
  payment_method?: Record<string, unknown> | null;
  payment_message?: string | null;
  payment_time?: string | null;
  payment_completion_time?: string | null;
  bank_reference?: string | null;
  error_details?: {
    error_code?: string;
    error_description?: string;
    error_reason?: string;
  } | null;
}

function buildCashfreeHeaders(config: CashfreeConfig): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "x-api-version": config.apiVersion,
    "x-client-id": config.appId,
    "x-client-secret": config.secretKey,
  };
}

export async function createCashfreeOrder(input: {
  orderId: string;
  amount: number;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  requestOrigin?: string;
}): Promise<CashfreeCreateOrderResponse> {
  const config = getCashfreeConfig();
  assertCashfreeCredentials(config);

  const configuredAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, "") || "";
  const requestOriginClean = input.requestOrigin?.replace(/\/+$/, "") || "";

  const returnBaseUrl =
    requestOriginClean.startsWith("https://") &&
    (!configuredAppUrl || configuredAppUrl.startsWith("http://localhost"))
      ? requestOriginClean
      : configuredAppUrl || requestOriginClean || config.appUrl;

  if (config.mode === "production" && !returnBaseUrl.startsWith("https://")) {
    throw new Error(
      "Cashfree Production requires an HTTPS APP_URL (e.g. https://trainings.perfionixai.com). http://localhost is rejected by Cashfree Production."
    );
  }

  const orderMeta: { return_url: string; notify_url?: string } = {
    return_url: `${returnBaseUrl}/payment/result?order_id={order_id}`,
  };

  // Cashfree requires HTTPS notify_url for webhook callbacks
  if (returnBaseUrl.startsWith("https://")) {
    orderMeta.notify_url = `${returnBaseUrl}/api/payment/webhook`;
  }

  const res = await fetch(`${config.baseUrl}/orders`, {
    method: "POST",
    headers: buildCashfreeHeaders(config),
    body: JSON.stringify({
      order_id: input.orderId,
      order_amount: input.amount,
      order_currency: "INR",
      customer_details: {
        customer_id: input.customerId,
        customer_name: input.customerName.slice(0, 100),
        customer_email: input.customerEmail,
        customer_phone: input.customerPhone,
      },
      order_meta: orderMeta,
      order_note: "Perfionix AI Training Program Registration",
    }),
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as Partial<CashfreeCreateOrderResponse> & {
    message?: string;
    code?: string;
    type?: string;
  };

  if (!res.ok || !data.payment_session_id) {
    throw new Error(
      data.message || `Cashfree order creation failed (HTTP ${res.status}).`
    );
  }

  return data as CashfreeCreateOrderResponse;
}

export async function fetchCashfreeOrder(
  orderId: string
): Promise<CashfreeOrderDetails> {
  const config = getCashfreeConfig();
  assertCashfreeCredentials(config);

  const res = await fetch(
    `${config.baseUrl}/orders/${encodeURIComponent(orderId)}`,
    {
      method: "GET",
      headers: buildCashfreeHeaders(config),
      cache: "no-store",
    }
  );

  const data = (await res.json().catch(() => ({}))) as Partial<CashfreeOrderDetails> & {
    message?: string;
  };
  if (!res.ok || !data.order_id) {
    throw new Error(
      data.message || `Unable to fetch Cashfree order (HTTP ${res.status}).`
    );
  }

  return data as CashfreeOrderDetails;
}

export async function fetchCashfreeOrderPayments(
  orderId: string
): Promise<CashfreePaymentItem[]> {
  const config = getCashfreeConfig();
  assertCashfreeCredentials(config);

  const res = await fetch(
    `${config.baseUrl}/orders/${encodeURIComponent(orderId)}/payments`,
    {
      method: "GET",
      headers: buildCashfreeHeaders(config),
      cache: "no-store",
    }
  );

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      data && typeof data === "object" && "message" in data
        ? String((data as { message?: string }).message)
        : `Unable to fetch Cashfree order payments (HTTP ${res.status}).`;
    throw new Error(msg);
  }

  return Array.isArray(data) ? (data as CashfreePaymentItem[]) : [];
}

/**
 * Verifies Cashfree webhook signature using HMAC-SHA256(timestamp + rawBody, secretKey)
 * encoded in Base64, compared with constant-time equality.
 */
export function verifyCashfreeWebhookSignature(params: {
  signature: string | null;
  timestamp: string | null;
  rawBody: string;
  secretKey?: string;
}): boolean {
  const { signature, timestamp, rawBody } = params;
  const secretKey = params.secretKey ?? getCashfreeConfig().secretKey;

  if (!signature || !timestamp || !rawBody || !secretKey) {
    return false;
  }

  const signedPayload = `${timestamp}${rawBody}`;
  const expectedSignature = crypto
    .createHmac("sha256", secretKey)
    .update(signedPayload)
    .digest("base64");

  const sigBuf = Buffer.from(signature.trim());
  const expBuf = Buffer.from(expectedSignature);

  if (sigBuf.length !== expBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function formatCashfreePaymentMethod(
  paymentGroup?: string | null,
  paymentMethod?: Record<string, unknown> | null
): string | null {
  if (paymentMethod && typeof paymentMethod === "object") {
    const keys = Object.keys(paymentMethod);
    if (keys.length > 0) {
      const firstKey = keys[0];
      if (firstKey && !paymentGroup) {
        return firstKey.toUpperCase();
      }
    }
  }
  if (!paymentGroup) return null;
  return paymentGroup.replace(/_/g, " ").toUpperCase();
}
