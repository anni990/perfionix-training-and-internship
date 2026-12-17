"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { load } from "@cashfreepayments/cashfree-js";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { PROGRAM_CONFIG } from "@/config/program";

type ExpectedView = "auto" | "success" | "failed" | "pending";

interface VerifyResponse {
  authorized: boolean;
  orderId: string;
  status: "Pending" | "Success" | "Failed" | "Verified" | "Rejected";
  verificationStatus?: "PENDING" | "APPROVED" | "REJECTED";
  reconciliationRequired?: boolean;
  reconciliationNote?: string | null;
  registrationStatus: "Pending" | "Confirmed" | "Failed";
  isTestPayment?: boolean;
  studentName?: string;
  amount?: number;
  currency?: string;
  transactionId?: string | null;
  paymentMethod?: string | null;
  completedAt?: string | null;
  failureReason?: string | null;
  error?: string;
}

export function PaymentResultClient({
  expectedView,
}: {
  expectedView: ExpectedView;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = searchParams.get("order_id")?.trim() || "";

  const [data, setData] = useState<VerifyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verifyPayment = useCallback(
    async (isManualCheck = false) => {
      if (!orderId) {
        setError("No payment order reference was provided.");
        setLoading(false);
        return;
      }

      if (isManualCheck) {
        setChecking(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetch("/api/payment/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId }),
        });
        const body = (await res.json().catch(() => ({}))) as VerifyResponse;
        if (!res.ok) {
          setError(body.error || "Unable to verify payment status.");
          return;
        }

        const isSuccess =
          body.status === "Success" || body.status === "Verified";
        const isFailed =
          body.status === "Failed" || body.status === "Rejected";
        const targetView: Exclude<ExpectedView, "auto"> = isSuccess
          ? "success"
          : isFailed
            ? "failed"
            : "pending";

        if (isSuccess && typeof window !== "undefined") {
          try {
            window.sessionStorage.removeItem("perfionix_reg_draft");
          } catch {
            // ignore storage access issues
          }
        }

        if (expectedView === "auto" || expectedView !== targetView) {
          router.replace(
            `/payment/${targetView}?order_id=${encodeURIComponent(orderId)}`
          );
          return;
        }

        setData(body);
      } catch {
        setError("Network error while verifying payment status.");
      } finally {
        setLoading(false);
        setChecking(false);
      }
    },
    [expectedView, orderId, router]
  );

  useEffect(() => {
    void verifyPayment(false);
  }, [verifyPayment]);

  useEffect(() => {
    if (
      expectedView !== "success" ||
      !data?.authorized ||
      data.isTestPayment ||
      data.reconciliationRequired ||
      data.verificationStatus !== "APPROVED" ||
      data.registrationStatus !== "Confirmed"
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      router.replace("/student/login?registered=1&paid=cashfree");
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [data, expectedView, router]);

  const handleRetryPayment = async () => {
    if (!orderId || retrying) return;
    setRetrying(true);
    setError(null);

    try {
      const res = await fetch("/api/payment/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, retry: true }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        orderId?: string;
        paymentSessionId?: string;
        alreadyCompleted?: boolean;
        recoveredOrderId?: string;
        error?: string;
      };

      if (body.alreadyCompleted || body.recoveredOrderId) {
        if (typeof window !== "undefined") {
          try {
            window.sessionStorage.removeItem("perfionix_reg_draft");
          } catch {
            // ignore storage errors
          }
        }
        const resolvedOrder = body.recoveredOrderId || orderId;
        router.replace(
          `/payment/success?order_id=${encodeURIComponent(resolvedOrder)}`
        );
        return;
      }

      if (!res.ok || !body.paymentSessionId || !body.orderId) {
        setError(
          body.error ||
            "Unable to start a retry session. Please return to registration to resume."
        );
        return;
      }

      const mode =
        process.env.NEXT_PUBLIC_CASHFREE_MODE === "production"
          ? "production"
          : "sandbox";
      const cashfree = await load({ mode });
      if (!cashfree) {
        setError("Unable to initialize Cashfree Checkout SDK.");
        return;
      }

      const checkoutRes = await cashfree.checkout({
        paymentSessionId: body.paymentSessionId,
        redirectTarget: "_self",
      });

      if (checkoutRes?.error) {
        router.replace(
          `/payment/result?order_id=${encodeURIComponent(body.orderId)}`
        );
      }
    } catch {
      setError("Network error while retrying payment.");
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-[#0b1120]/95 p-8 text-center shadow-2xl">
        <Loader2 className="mx-auto h-12 w-12 animate-spin text-amber-300" />
        <h1 className="mt-4 text-2xl font-bold text-white">
          Verifying Payment with Cashfree
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          Please wait while we confirm your transaction status securely from our server...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-rose-500/35 bg-[#0b1120]/95 p-8 text-center shadow-2xl">
        <AlertCircle className="mx-auto h-12 w-12 text-rose-400" />
        <h1 className="mt-4 text-2xl font-bold text-white">
          Unable to Verify Payment
        </h1>
        <p className="mt-2 text-sm text-rose-200">{error}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {orderId ? (
            <button
              type="button"
              onClick={() => void verifyPayment(true)}
              disabled={checking}
              className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
              <span>Try Again</span>
            </button>
          ) : null}
          <Link
            href="/register"
            className="rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            Back to Registration
          </Link>
        </div>
      </div>
    );
  }

  if (!data) return null;

  // Privacy protection: never reveal another student's payment details
  if (!data.authorized) {
    const isSuccess = data.status === "Success" || data.status === "Verified";
    const isFailed = data.status === "Failed" || data.status === "Rejected";
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-white/15 bg-[#0b1120]/95 p-8 text-center shadow-2xl">
        <ShieldAlert className="mx-auto h-12 w-12 text-amber-300" />
        <h1 className="mt-4 text-2xl font-bold text-white">
          {isSuccess
            ? "Payment Confirmed"
            : isFailed
              ? "Payment Not Completed"
              : "Payment Verification In Progress"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          Order <span className="font-mono text-white">{data.orderId}</span> is
          currently marked as{" "}
          <span className="font-semibold text-amber-300">{data.status}</span>. For
          student privacy, personal details are only shown in the browser session that
          initiated the checkout.
        </p>
        <p className="mt-3 text-xs text-slate-400">
          If you completed this payment on another device, contact{" "}
          {PROGRAM_CONFIG.contact.email} or {PROGRAM_CONFIG.contact.phone}.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/register"
            className="rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-300"
          >
            Go to Registration
          </Link>
        </div>
      </div>
    );
  }

  if (expectedView === "success") {
    const isTest = Boolean(data.isTestPayment);
    const isReconciliationRequired = Boolean(data.reconciliationRequired);
    const isAutoApproved =
      !isTest &&
      !isReconciliationRequired &&
      (data.verificationStatus === "APPROVED" ||
        data.registrationStatus === "Confirmed");

    return (
      <div
        className={`mx-auto max-w-xl rounded-3xl border bg-[#0b1120]/95 p-8 shadow-2xl ${
          isReconciliationRequired
            ? "border-amber-400/45"
            : "border-emerald-400/35"
        }`}
      >
        <div className="text-center">
          {isReconciliationRequired ? (
            <ShieldAlert className="mx-auto h-14 w-14 text-amber-300" />
          ) : (
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-400" />
          )}
          <p
            className={`mt-4 text-xs font-semibold uppercase tracking-[0.2em] ${
              isReconciliationRequired ? "text-amber-300" : "text-emerald-300"
            }`}
          >
            {isTest
              ? "Live Test Payment Verified"
              : isReconciliationRequired
                ? "Payment Captured · Seat Reconciliation Required"
                : isAutoApproved
                  ? "Automatically Verified · Seat Confirmed"
                  : "Payment Received · Awaiting Admin Approval"}
          </p>
          <h1
            className="mt-1.5 text-3xl font-bold text-white"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {isTest
              ? "Payment Successful"
              : isReconciliationRequired
                ? "Payment Under Reconciliation"
                : "Registration Confirmed"}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {isTest ? (
              <>
                Live gateway test payment verified for{" "}
                <strong className="text-white">{data.studentName}</strong>. Because
                temporary ₹1 test mode is active, regular paid registration confirmation
                is not granted for this test transaction.
              </>
            ) : isReconciliationRequired ? (
              <>
                Your payment was captured after the temporary seat hold expired and all
                batch seats were filled. Our admin team has flagged this transaction for
                reconciliation or refund handling.
                {data.reconciliationNote ? ` (${data.reconciliationNote})` : ""}
              </>
            ) : isAutoApproved ? (
              <>
                Payment successful! Your registration has been confirmed, and your seat
                has been reserved. You can now access your student dashboard.
              </>
            ) : (
              <>
                Registration Successful, <strong className="text-white">{data.studentName}</strong>!
                Your payment has been received and submitted for admin verification. Please sign
                in to your student account to track your verification and enrollment status.
              </>
            )}
          </p>
          {isAutoApproved ? (
            <p className="mt-2 text-xs text-cyan-300">
              Redirecting to student login...
            </p>
          ) : null}
        </div>

        <div className="mt-6 space-y-3 rounded-2xl border border-white/10 bg-slate-950/80 p-5 text-sm">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Student Name</span>
            <span className="font-semibold text-white">{data.studentName}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Amount Paid</span>
            <span className="font-bold text-emerald-300">
              ₹{Number(data.amount ?? 0).toLocaleString("en-IN")}{" "}
              {data.currency || "INR"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Transaction ID</span>
            <span className="font-mono text-xs text-slate-200">
              {data.transactionId || "Confirmed"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Order ID</span>
            <span className="font-mono text-xs text-slate-300">{data.orderId}</span>
          </div>
          {data.paymentMethod ? (
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-400">Payment Method</span>
              <span className="text-slate-200">{data.paymentMethod}</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Registration Status</span>
            <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              {data.registrationStatus}
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/student/login?registered=1"
            className="rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 hover:brightness-105"
          >
            Sign In to Student Portal
          </Link>
          <Link
            href="/"
            className="rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (expectedView === "failed") {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-rose-500/35 bg-[#0b1120]/95 p-8 shadow-2xl">
        <div className="text-center">
          <XCircle className="mx-auto h-14 w-14 text-rose-400" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-rose-300">
            Payment Incomplete
          </p>
          <h1
            className="mt-1.5 text-3xl font-bold text-white"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Payment Failed
          </h1>
          <p className="mt-2 text-sm text-rose-200">
            Your payment was not completed. Your registration has not been submitted. Please
            retry the payment to complete your registration.
          </p>
          {data.failureReason ? (
            <p className="mt-2 text-xs text-slate-400">
              Gateway details: {data.failureReason}
            </p>
          ) : null}
        </div>

        <div className="mt-6 space-y-2.5 rounded-2xl border border-white/10 bg-slate-950/80 p-4 text-xs text-slate-300">
          {data.studentName ? (
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Student</span>
              <span className="font-medium text-white">{data.studentName}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-3">
            <span className="text-slate-400">Order ID</span>
            <span className="font-mono text-slate-200">{data.orderId}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-slate-400">Amount</span>
            <span className="font-semibold text-amber-300">
              ₹{Number(data.amount ?? 0).toLocaleString("en-IN")} INR
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleRetryPayment}
            disabled={retrying}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 hover:brightness-105 disabled:opacity-55"
          >
            {retrying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Starting Checkout...</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                <span>Retry Payment</span>
              </>
            )}
          </button>
          <Link
            href="/register?restore=1"
            className="rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            Edit Registration
          </Link>
        </div>
      </div>
    );
  }

  // Pending view
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-amber-400/35 bg-[#0b1120]/95 p-8 shadow-2xl">
      <div className="text-center">
        <Clock className="mx-auto h-14 w-14 text-amber-300" />
        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
          Verification In Progress
        </p>
        <h1
          className="mt-1.5 text-3xl font-bold text-white"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Payment Pending
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          We are waiting for Cashfree to finalize your payment confirmation. If you
          already completed the payment in your UPI or banking app, click below to check
          the latest status.
        </p>
      </div>

      <div className="mt-6 space-y-2.5 rounded-2xl border border-white/10 bg-slate-950/80 p-4 text-xs text-slate-300">
        {data.studentName ? (
          <div className="flex justify-between gap-3">
            <span className="text-slate-400">Student</span>
            <span className="font-medium text-white">{data.studentName}</span>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Order ID</span>
          <span className="font-mono text-slate-200">{data.orderId}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Amount</span>
          <span className="font-semibold text-amber-300">
            ₹{Number(data.amount ?? 0).toLocaleString("en-IN")} INR
          </span>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => void verifyPayment(true)}
          disabled={checking}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 hover:brightness-105 disabled:opacity-55"
        >
          <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
          <span>{checking ? "Checking Status..." : "Check Payment Status"}</span>
        </button>
        <button
          type="button"
          onClick={handleRetryPayment}
          disabled={retrying}
          className="rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-55"
        >
          {retrying ? "Starting Checkout..." : "Retry Payment"}
        </button>
      </div>
    </div>
  );
}
