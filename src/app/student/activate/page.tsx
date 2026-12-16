"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  X,
} from "lucide-react";
import { evaluatePasswordChecks, validateConfirmPassword } from "@/lib/validation";

export default function StudentActivatePage() {
  const router = useRouter();
  const [registrationId, setRegistrationId] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const evalPw = evaluatePasswordChecks(password);
  const confirmErr =
    confirmPassword.length > 0
      ? validateConfirmPassword(password, confirmPassword)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/student/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registrationId,
          email,
          mobile,
          password,
          confirmPassword,
          rememberMe: true,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || "Unable to activate account.");
        return;
      }
      router.replace("/student/dashboard");
      router.refresh();
    } catch {
      setError("Network error while activating password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="neural-fallback-bg min-h-screen bg-[#090a0f] px-4 py-8 text-slate-100">
      <div className="mx-auto max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/images/perfionix-logo.svg"
              alt="Perfionix AI"
              width={32}
              height={32}
              className="h-8 w-8 object-contain"
            />
            <span className="font-bold text-white">
              Perfionix <span className="text-cyan-400">AI</span>
            </span>
          </Link>
          <Link
            href="/student/login"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Sign In</span>
          </Link>
        </div>

        <div className="glass-panel rounded-3xl p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-2.5 text-amber-300">
            <KeyRound className="h-5 w-5" />
            <h1 className="text-xl font-bold text-white">
              Legacy Account Password Setup
            </h1>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            For students registered prior to password creation: verify your
            Registration ID, email, and mobile number to create your login
            password.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Registration ID *
              </label>
              <input
                type="text"
                required
                value={registrationId}
                onChange={(e) => setRegistrationId(e.target.value)}
                placeholder="e.g. cm..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Registered Email *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@college.edu"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Registered 10-Digit Mobile *
              </label>
              <input
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="9876543210"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Create Password *
              </label>
              <div className="relative mt-1 flex items-center">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-amber-300 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-2.5 p-1 text-slate-400 hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-[11px]">
                {[
                  { label: "8+ chars", met: evalPw.minLength },
                  { label: "Uppercase", met: evalPw.hasUppercase },
                  { label: "Lowercase", met: evalPw.hasLowercase },
                  { label: "Digit", met: evalPw.hasDigit },
                  { label: "Special char", met: evalPw.hasSpecial },
                  { label: "No spaces", met: evalPw.noWhitespace },
                ].map((item) => (
                  <span
                    key={item.label}
                    className={`inline-flex items-center gap-1 ${
                      item.met ? "text-emerald-400" : "text-slate-400"
                    }`}
                  >
                    {item.met ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <X className="h-3 w-3 text-slate-500" />
                    )}
                    {item.label}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Confirm Password *
              </label>
              <input
                type={showPassword ? "text" : "password"}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
              />
              {confirmErr ? (
                <p className="mt-1 text-xs text-rose-400">{confirmErr}</p>
              ) : null}
            </div>

            {error ? (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || !evalPw.isValid || Boolean(confirmErr)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Activating...</span>
                </>
              ) : (
                <span>Activate &amp; Sign In</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
