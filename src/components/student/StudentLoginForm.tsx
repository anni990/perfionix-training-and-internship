"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";
import { PROGRAM_CONFIG } from "@/config/program";
import { AuthLoadingOverlay } from "@/components/auth/AuthLoadingOverlay";

export function StudentLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const justRegistered = searchParams.get("registered") === "1";
  const paidChannel = searchParams.get("paid");
  const justActivated = searchParams.get("activated") === "1";
  const sessionRevoked = searchParams.get("revoked") === "1";
  const nextPath = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsActivation, setNeedsActivation] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);
    setNeedsActivation(false);

    try {
      const res = await fetch("/api/student/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, rememberMe }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || "Invalid email address or password.");
        if (body.needsActivation) {
          setNeedsActivation(true);
        }
        return;
      }

      const target =
        nextPath && nextPath.startsWith("/student")
          ? nextPath
          : "/student/dashboard";
      router.replace(target);
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="neural-fallback-bg flex min-h-screen flex-col justify-between bg-[#090a0f] px-4 py-8 text-slate-100 sm:px-6">
      {/* Top Brand Header matching Perfionix AI + Stitch Login layout */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/images/perfionix-logo.svg"
            alt="Perfionix AI logo"
            width={34}
            height={34}
            className="h-8 w-8 object-contain"
            priority
          />
          <span className="text-base font-bold tracking-tight text-white sm:text-lg">
            Perfionix <span className="text-cyan-400">AI</span>
          </span>
        </Link>

        <span className="inline-flex items-center rounded-full border border-cyan-400/25 bg-cyan-400/10 px-3 py-1 font-mono text-xs text-cyan-200">
          AI/ML Training Portal
        </span>
      </header>

      {/* Centered Auth Card */}
      <main className="mx-auto my-8 w-full max-w-md">
        <article className="glass-panel flex flex-col gap-6 rounded-3xl p-6 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:p-8">
          <header className="space-y-1.5">
            <h1
              className="text-2xl font-bold text-white"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Student Sign In
            </h1>
            <p className="text-sm leading-relaxed text-slate-400">
              Sign in with your registered email and password to view your payment
              verification status, live training sessions, and AI/ML assignments.
            </p>
          </header>

          {sessionRevoked ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-950/30 p-3.5 text-xs leading-relaxed text-amber-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>
                Your student access was revoked or your session expired. Please sign in
                again if your enrollment is still active, or contact support.
              </span>
            </div>
          ) : null}

          {justRegistered ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-400/35 bg-emerald-950/30 p-3.5 text-xs leading-relaxed text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                {paidChannel === "cashfree"
                  ? "Payment successful! Your registration has been confirmed, and your seat has been reserved. Sign in below to access your student dashboard."
                  : "Registration Successful! Your registration has been submitted. Sign in below to track your payment verification and enrollment status."}
              </span>
            </div>
          ) : null}

          {justActivated ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-400/35 bg-emerald-950/30 p-3.5 text-xs leading-relaxed text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>Password activated! You can now access your student workspace.</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <div>
              <label
                htmlFor="studentEmail"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Registered Email or Registration ID *
              </label>
              <div className="relative mt-1.5 flex items-center">
                <Mail className="pointer-events-none absolute left-3.5 z-10 h-4 w-4 text-slate-400" />
                <input
                  id="studentEmail"
                  name="email"
                  type="text"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@college.edu or PERFIONIX001"
                  className="auth-dark-input w-full rounded-xl border border-white/10 bg-[#090a0f]/85 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 transition focus:border-amber-300 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="studentPassword"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
                >
                  Password *
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotHelp((prev) => !prev)}
                  className="text-xs font-medium text-cyan-300 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative mt-1.5 flex items-center">
                <Lock className="pointer-events-none absolute left-3.5 z-10 h-4 w-4 text-slate-400" />
                <input
                  id="studentPassword"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="auth-dark-input w-full rounded-xl border border-white/10 bg-[#090a0f]/85 py-2.5 pl-10 pr-11 text-sm text-white placeholder-slate-500 transition focus:border-amber-300 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 z-10 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {showForgotHelp ? (
              <div className="flex items-start gap-2 rounded-xl border border-cyan-400/25 bg-cyan-950/25 p-3 text-xs leading-relaxed text-cyan-100">
                <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
                <div>
                  <p className="font-semibold text-cyan-200">
                    Need help accessing your account?
                  </p>
                  <p className="mt-0.5 text-slate-300">
                    Contact Perfionix AI support at{" "}
                    <span className="text-white">{PROGRAM_CONFIG.contact.email}</span> or{" "}
                    <span className="text-white">{PROGRAM_CONFIG.contact.phone}</span>.
                    Registered before passwords were added?{" "}
                    <Link
                      href="/student/activate"
                      className="font-semibold text-amber-300 underline"
                    >
                      Activate your account password
                    </Link>
                    .
                  </p>
                </div>
              </div>
            ) : null}

            <label className="inline-flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 bg-[#070a12] text-amber-400 focus:ring-amber-400"
              />
              <span>Remember me on this device</span>
            </label>

            {error ? (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
                {needsActivation ? (
                  <Link
                    href="/student/activate"
                    className="inline-flex items-center gap-1 font-semibold text-amber-300 underline"
                  >
                    <span>Set up your account password now</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : null}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-[0_0_24px_rgba(250,204,21,0.28)] transition hover:brightness-105 disabled:opacity-55"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="border-t border-white/10 pt-4 text-center text-xs text-slate-400">
            New Student?{" "}
            <Link
              href="/register"
              className="font-semibold text-amber-300 hover:underline"
            >
              Register Now
            </Link>
          </div>
        </article>
      </main>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>Perfionix AI · Training &amp; Mentorship Program</span>
        <Link href="/contact" className="hover:text-slate-300">
          Need help? Contact Support
        </Link>
      </footer>
      <AuthLoadingOverlay visible={submitting} label="Signing in..." />
    </div>
  );
}
