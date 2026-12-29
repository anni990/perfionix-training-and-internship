"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { load } from "@cashfreepayments/cashfree-js";
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Info,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import {
  BRANCH_OPTIONS,
  DEFAULT_INTERNSHIP_COURSE,
  DEFAULT_INTERNSHIP_COURSE_LABEL,
  PROGRAM_CONFIG,
  TECHNICAL_SKILL_OPTIONS,
} from "@/config/program";
import {
  BEFORE_VERSION_RELOAD_EVENT,
  GATEWAY_BROADCAST_CHANNEL,
} from "@/components/public/DeploymentVersionGuard";
import type { PublicPaymentGatewayConfig } from "@/lib/payment-gateway";
import type { PublicRegistrationStatus } from "@/lib/registration-cycles";
import {
  evaluatePasswordChecks,
  isValidUpiUtr,
  MISSING_RESUME_ERROR,
  MISSING_SCREENSHOT_ERROR,
  validateConfirmPassword,
  validatePassword,
  validateRegistrationFields,
  validateResumeMeta,
  validateScreenshotMeta,
  validateUpiUtr,
  type RegistrationPayload,
  type ValidationErrors,
} from "@/lib/validation";

const INITIAL_FORM: RegistrationPayload = {
  student_name: "",
  college_name: "",
  branch: "",
  internship_course: DEFAULT_INTERNSHIP_COURSE,
  mobile: "",
  email: "",
  linkedin_url: "",
  github_url: "",
  technical_skills: [],
};

type UniqueFieldKey =
  | "mobile"
  | "email"
  | "linkedin_url"
  | "github_url"
  | "upi_utr";

const REG_DRAFT_STORAGE_KEY = "perfionix_reg_draft";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtensionLabel(filename: string): string {
  const ext = filename.split(".").pop()?.trim().toUpperCase();
  return ext || "FILE";
}

function formatCountdownParts(targetIso: string | null, nowMs: number | null) {
  if (!targetIso || nowMs === null) return null;
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) return null;
  const diff = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    expired: diff === 0,
    days,
    hours,
    minutes,
    seconds,
  };
}

export function RegistrationForm({
  cashfreeEnabled = true,
  initialGatewayConfig,
  initialRegistrationStatus,
}: {
  cashfreeEnabled?: boolean;
  initialGatewayConfig?: PublicPaymentGatewayConfig;
  initialRegistrationStatus: PublicRegistrationStatus;
}) {
  const [regStatus, setRegStatus] = useState<PublicRegistrationStatus>(
    initialRegistrationStatus
  );

  const activePricing = regStatus.pricing ?? {
    originalPrice: 999,
    discountedPrice: PROGRAM_CONFIG.feeInr,
    discountPercentage: Math.max(
      0,
      Math.round(((999 - PROGRAM_CONFIG.feeInr) / 999) * 100)
    ),
    savingsAmount: Math.max(0, 999 - PROGRAM_CONFIG.feeInr),
    discountEnabled: true,
    marketingLabel: "Limited Time Offer",
    finalPayableAmount: PROGRAM_CONFIG.feeInr,
  };
  const originalPriceDisplay = `₹${activePricing.originalPrice.toLocaleString("en-IN")}`;
  const finalPayableDisplay = `₹${activePricing.finalPayableAmount.toLocaleString("en-IN")}`;
  const savingsDisplay = `₹${activePricing.savingsAmount.toLocaleString("en-IN")}`;
  const showPromoDiscount =
    activePricing.discountEnabled &&
    activePricing.originalPrice > activePricing.finalPayableAmount;
  const [gatewayConfig, setGatewayConfig] = useState<PublicPaymentGatewayConfig>(
    () =>
      initialGatewayConfig ?? {
        activePaymentGateway: cashfreeEnabled ? "CASHFREE" : "QR",
        cashfreeEnabled,
        configVersion: 1,
        updatedAt: new Date(0).toISOString(),
        appVersion: process.env.NEXT_PUBLIC_APP_VERSION?.trim() || "dev",
      }
  );
  const [gatewaySyncStatus, setGatewaySyncStatus] = useState<
    "synced" | "syncing" | "error"
  >("synced");
  const [gatewaySwitchNotice, setGatewaySwitchNotice] = useState<string | null>(
    null
  );
  const [nowMs, setNowMs] = useState<number | null>(null);
  const autoReopenTriggeredRef = useRef<string | null>(null);

  const [form, setForm] = useState<RegistrationPayload>(INITIAL_FORM);
  const [branchSelection, setBranchSelection] = useState<string>("");
  const [customBranch, setCustomBranch] = useState<string>("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [duplicateErrors, setDuplicateErrors] = useState<
    Partial<Record<UniqueFieldKey, string>>
  >({});

  // Live database-backed payment gateway toggle (synced across tabs & admin updates)
  const useCashfree = gatewayConfig.cashfreeEnabled;

  // Password creation state
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmPasswordTouched, setConfirmPasswordTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [serverPasswordError, setServerPasswordError] = useState<string | null>(null);
  const [serverConfirmPasswordError, setServerConfirmPasswordError] = useState<
    string | null
  >(null);

  // Resume state (mandatory for both methods)
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);

  // Manual QR payment state
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [upiUtr, setUpiUtr] = useState<string>("");
  const [utrTouched, setUtrTouched] = useState(false);

  const [resumeNotice, setResumeNotice] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [manualSuccessMessage, setManualSuccessMessage] = useState<string | null>(
    null
  );
  const [submitStage, setSubmitStage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resumeInputRef = useRef<HTMLInputElement>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const latestCheckedValueRef = useRef<Partial<Record<UniqueFieldKey, string>>>(
    {}
  );

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(REG_DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        form?: Partial<RegistrationPayload>;
        branchSelection?: string;
        customBranch?: string;
      };
      if (parsed?.form) {
        setForm((prev) => ({
          ...prev,
          student_name: parsed.form?.student_name ?? prev.student_name,
          college_name: parsed.form?.college_name ?? prev.college_name,
          branch: parsed.form?.branch ?? prev.branch,
          internship_course:
            parsed.form?.internship_course || DEFAULT_INTERNSHIP_COURSE,
          mobile: parsed.form?.mobile ?? prev.mobile,
          email: parsed.form?.email ?? prev.email,
          linkedin_url: parsed.form?.linkedin_url ?? prev.linkedin_url,
          github_url: parsed.form?.github_url ?? prev.github_url,
          technical_skills: Array.isArray(parsed.form?.technical_skills)
            ? parsed.form.technical_skills
            : prev.technical_skills,
        }));
      }
      if (typeof parsed?.branchSelection === "string") {
        setBranchSelection(parsed.branchSelection);
      }
      if (typeof parsed?.customBranch === "string") {
        setCustomBranch(parsed.customBranch);
      }
      setResumeNotice(
        "Your previously entered registration details have been restored. Re-enter your password and re-attach your resume to continue."
      );
    } catch {
      // ignore corrupted session draft
    }
  }, []);

  useEffect(() => {
    if (!manualSuccessMessage) return;
    const timer = window.setTimeout(() => {
      router.push("/student/login?registered=1");
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [manualSuccessMessage, router]);

  const refreshRegistrationStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/registration-status", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as PublicRegistrationStatus;
      if (body && typeof body.maxLimit === "number") {
        setRegStatus(body);
      }
    } catch {
      // Keep current status cleanly on transient polling errors
    }
  }, []);

  // Poll seat availability cleanly and refresh on tab focus so UI updates without manual reload
  useEffect(() => {
    void refreshRegistrationStatus();
    const poll = window.setInterval(() => {
      void refreshRegistrationStatus();
    }, 5000);
    const onFocus = () => {
      void refreshRegistrationStatus();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshRegistrationStatus();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshRegistrationStatus]);

  const applyLatestGatewayConfig = useCallback(
    (nextConfig: PublicPaymentGatewayConfig, showNotice = true) => {
      setGatewayConfig((prev) => {
        if (
          nextConfig.configVersion === prev.configVersion &&
          nextConfig.activePaymentGateway === prev.activePaymentGateway
        ) {
          return prev;
        }

        if (nextConfig.activePaymentGateway !== prev.activePaymentGateway) {
          setServerError(null);
          if (nextConfig.cashfreeEnabled) {
            setScreenshotError(null);
          }
          if (showNotice) {
            setGatewaySwitchNotice(
              nextConfig.cashfreeEnabled
                ? "Payment method updated to Cashfree Payment Gateway. Your entered form details have been preserved."
                : "Payment method updated to PhonePe QR Code Payment. Your entered form details have been preserved."
            );
          }
        }
        return nextConfig;
      });
    },
    []
  );

  const syncGatewayConfig = useCallback(
    async (options?: {
      showNotice?: boolean;
      broadcast?: boolean;
    }): Promise<PublicPaymentGatewayConfig | null> => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setGatewaySyncStatus("error");
        return null;
      }

      try {
        const res = await fetch("/api/settings/payment-gateway", {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
        if (!res.ok) {
          setGatewaySyncStatus("error");
          return null;
        }
        const latest = (await res.json()) as PublicPaymentGatewayConfig;
        if (
          !latest ||
          (latest.activePaymentGateway !== "CASHFREE" &&
            latest.activePaymentGateway !== "QR")
        ) {
          setGatewaySyncStatus("error");
          return null;
        }

        setGatewaySyncStatus("synced");
        applyLatestGatewayConfig(latest, options?.showNotice ?? true);

        if (options?.broadcast && typeof BroadcastChannel !== "undefined") {
          try {
            const channel = new BroadcastChannel(GATEWAY_BROADCAST_CHANNEL);
            channel.postMessage({
              type: "GATEWAY_CONFIG_UPDATED",
              config: latest,
            });
            channel.close();
          } catch {
            // ignore BroadcastChannel failures
          }
        }

        return latest;
      } catch {
        setGatewaySyncStatus("error");
        return null;
      }
    },
    [applyLatestGatewayConfig]
  );

  // Sync payment gateway configuration across tabs every 10s + focus + visibility + online + BroadcastChannel
  useEffect(() => {
    void syncGatewayConfig({ showNotice: true });

    const interval = window.setInterval(() => {
      if (!isSubmitting) {
        void syncGatewayConfig({ showNotice: true });
      }
    }, 10_000);

    const onFocus = () => {
      if (!isSubmitting) void syncGatewayConfig({ showNotice: true });
    };
    const onOnline = () => {
      void syncGatewayConfig({ showNotice: true });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && !isSubmitting) {
        void syncGatewayConfig({ showNotice: true });
      }
    };

    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(GATEWAY_BROADCAST_CHANNEL);
        channel.onmessage = (event: MessageEvent) => {
          const msg = event?.data as {
            type?: string;
            config?: PublicPaymentGatewayConfig;
          };
          if (msg?.type === "GATEWAY_CONFIG_UPDATED" && msg.config) {
            setGatewaySyncStatus("synced");
            applyLatestGatewayConfig(msg.config, true);
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      channel?.close();
    };
  }, [applyLatestGatewayConfig, isSubmitting, syncGatewayConfig]);

  // Preserve non-sensitive registration form fields before automatic deployment version reloads
  useEffect(() => {
    const saveNonSensitiveDraft = () => {
      try {
        const hasAnyInput =
          Boolean(form.student_name.trim()) ||
          Boolean(form.college_name.trim()) ||
          Boolean(form.mobile.trim()) ||
          Boolean(form.email.trim()) ||
          Boolean(form.linkedin_url.trim()) ||
          Boolean(form.github_url.trim()) ||
          Boolean(branchSelection) ||
          form.technical_skills.length > 0;
        if (!hasAnyInput) return;

        window.sessionStorage.setItem(
          REG_DRAFT_STORAGE_KEY,
          JSON.stringify({
            form: {
              ...form,
              internship_course: DEFAULT_INTERNSHIP_COURSE,
            },
            branchSelection,
            customBranch,
          })
        );
      } catch {
        // ignore storage quota issues
      }
    };

    window.addEventListener(BEFORE_VERSION_RELOAD_EVENT, saveNonSensitiveDraft);
    return () => {
      window.removeEventListener(
        BEFORE_VERSION_RELOAD_EVENT,
        saveNonSensitiveDraft
      );
    };
  }, [branchSelection, customBranch, form]);

  // Countdown tick & automatic IST reopening when nextOpenAt arrives
  useEffect(() => {
    if (regStatus.isOpen || !regStatus.nextOpenAt) {
      setNowMs(null);
      return;
    }

    setNowMs(Date.now());
    const tick = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      const targetMs = new Date(regStatus.nextOpenAt!).getTime();
      if (
        !Number.isNaN(targetMs) &&
        current >= targetMs &&
        autoReopenTriggeredRef.current !== regStatus.nextOpenAt
      ) {
        autoReopenTriggeredRef.current = regStatus.nextOpenAt;
        void refreshRegistrationStatus();
      }
    }, 1000);

    return () => window.clearInterval(tick);
  }, [regStatus.isOpen, regStatus.nextOpenAt, refreshRegistrationStatus]);

  const fieldErrors: ValidationErrors = useMemo(
    () => validateRegistrationFields(form),
    [form]
  );

  const passwordEval = useMemo(
    () => evaluatePasswordChecks(password),
    [password]
  );
  const passwordValidationError = useMemo(
    () => validatePassword(password) ?? undefined,
    [password]
  );
  const confirmValidationError = useMemo(
    () => validateConfirmPassword(password, confirmPassword) ?? undefined,
    [password, confirmPassword]
  );

  const utrValidationError = useMemo(() => {
    return validateUpiUtr(upiUtr) ?? undefined;
  }, [upiUtr]);

  const activeUtrError =
    (utrTouched && utrValidationError) || duplicateErrors.upi_utr || undefined;

  const hasValidFields = Object.keys(fieldErrors).length === 0;
  const hasValidPassword =
    passwordEval.isValid &&
    confirmPassword === password &&
    confirmPassword.length > 0;
  const hasValidResume =
    resumeFile !== null && validateResumeMeta(resumeFile) === null;
  const hasValidScreenshot =
    screenshotFile !== null && validateScreenshotMeta(screenshotFile) === null;
  const hasValidUtr = !utrValidationError && !duplicateErrors.upi_utr;

  const canSubmitManual =
    hasValidFields &&
    hasValidPassword &&
    hasValidResume &&
    hasValidScreenshot &&
    hasValidUtr &&
    gatewaySyncStatus !== "error" &&
    !isSubmitting;

  const getFieldError = (key: keyof RegistrationPayload): string | undefined => {
    if (touched[key] && fieldErrors[key]) {
      return fieldErrors[key];
    }
    if (
      (key === "mobile" ||
        key === "email" ||
        key === "linkedin_url" ||
        key === "github_url") &&
      duplicateErrors[key]
    ) {
      return duplicateErrors[key];
    }
    return undefined;
  };

  const inputClass = (hasError: boolean) =>
    `mt-1.5 w-full rounded-xl border bg-slate-950/90 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none ${
      hasError
        ? "border-rose-500 focus:border-rose-400"
        : "border-slate-700 focus:border-cyan-400"
    }`;

  const checkUniqueField = async (key: UniqueFieldKey, rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return;

    latestCheckedValueRef.current[key] = rawValue;

    try {
      const res = await fetch("/api/register/check-unique", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: trimmed }),
      });
      if (!res.ok) return;

      const data = (await res.json()) as {
        duplicates?: Partial<Record<UniqueFieldKey, string>>;
      };

      if (latestCheckedValueRef.current[key] !== rawValue) {
        return;
      }

      setDuplicateErrors((prev) => {
        const next = { ...prev };
        if (data.duplicates?.[key]) {
          next[key] = data.duplicates[key];
        } else {
          delete next[key];
        }
        return next;
      });
    } catch {
      // Non-blocking on blur; backend still enforces uniqueness on submit
    }
  };

  const handleFieldChange = (
    key: keyof Omit<RegistrationPayload, "technical_skills">,
    value: string
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setServerError(null);
    setResumeNotice(null);
    if (
      key === "mobile" ||
      key === "email" ||
      key === "linkedin_url" ||
      key === "github_url"
    ) {
      latestCheckedValueRef.current[key] = value;
      setDuplicateErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleBlur = (key: keyof RegistrationPayload) => {
    setTouched((prev) => ({ ...prev, [key]: true }));
    if (
      key === "mobile" ||
      key === "email" ||
      key === "linkedin_url" ||
      key === "github_url"
    ) {
      const currentValue = form[key];
      const nextErrors = validateRegistrationFields(form);
      if (!nextErrors[key] && currentValue.trim()) {
        void checkUniqueField(key, currentValue);
      }
    }
  };

  const toggleSkill = (skill: string) => {
    setTouched((prev) => ({ ...prev, technical_skills: true }));
    setServerError(null);
    setForm((prev) => {
      const exists = prev.technical_skills.includes(skill);
      return {
        ...prev,
        technical_skills: exists
          ? prev.technical_skills.filter((s) => s !== skill)
          : [...prev.technical_skills, skill],
      };
    });
  };

  const handleResumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setServerError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      return;
    }

    const err = validateResumeMeta(file);
    if (err) {
      setResumeError(err);
      setResumeFile(null);
      if (resumeInputRef.current) {
        resumeInputRef.current.value = "";
      }
      return;
    }

    setResumeError(null);
    setResumeFile(file);
  };

  const handleRemoveResume = () => {
    setResumeFile(null);
    setResumeError(MISSING_RESUME_ERROR);
    if (resumeInputRef.current) {
      resumeInputRef.current.value = "";
    }
  };

  const handleReplaceResume = () => {
    if (resumeInputRef.current) {
      resumeInputRef.current.value = "";
      resumeInputRef.current.click();
    }
  };

  const handleScreenshotChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setServerError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      return;
    }

    const err = validateScreenshotMeta(file);
    if (err) {
      setScreenshotError(err);
      setScreenshotFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      if (screenshotInputRef.current) {
        screenshotInputRef.current.value = "";
      }
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setScreenshotError(null);
    setScreenshotFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveScreenshot = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setScreenshotFile(null);
    setPreviewUrl(null);
    setScreenshotError(MISSING_SCREENSHOT_ERROR);
    if (screenshotInputRef.current) {
      screenshotInputRef.current.value = "";
    }
  };

  const handleReplaceScreenshot = () => {
    if (screenshotInputRef.current) {
      screenshotInputRef.current.value = "";
      screenshotInputRef.current.click();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setServerError(null);
    setResumeNotice(null);

    setTouched({
      student_name: true,
      college_name: true,
      branch: true,
      internship_course: true,
      mobile: true,
      email: true,
      linkedin_url: true,
      github_url: true,
      technical_skills: true,
    });
    setPasswordTouched(true);
    setConfirmPasswordTouched(true);
    setUtrTouched(true);

    const currentFieldErrors = validateRegistrationFields(form);
    const pwErr = validatePassword(password);
    const confirmPwErr = validateConfirmPassword(password, confirmPassword);
    const resumeErr = validateResumeMeta(resumeFile);
    if (resumeErr) setResumeError(resumeErr);

    const screenshotErr = !useCashfree
      ? validateScreenshotMeta(screenshotFile)
      : null;
    if (!useCashfree && screenshotErr) {
      setScreenshotError(screenshotErr);
    }

    if (
      Object.keys(currentFieldErrors).length > 0 ||
      pwErr ||
      confirmPwErr ||
      resumeErr ||
      !resumeFile ||
      (!useCashfree && (screenshotErr || !screenshotFile || Boolean(utrValidationError)))
    ) {
      return;
    }

    setIsSubmitting(true);
    setSubmitStage("Verifying active payment gateway...");

    let keepTransactionLockAfterRedirect = false;
    window.__perfionixCheckoutInProgress = true;

    try {
      // Always revalidate active payment gateway before initiating registration or payment
      const latestGateway = await syncGatewayConfig({
        showNotice: false,
        broadcast: true,
      });
      if (!latestGateway) {
        setServerError(
          "Unable to verify the latest payment gateway configuration right now. New payments are temporarily paused—please check your internet connection and try again."
        );
        return;
      }

      if (
        latestGateway.activePaymentGateway !== gatewayConfig.activePaymentGateway
      ) {
        setGatewaySwitchNotice(
          latestGateway.cashfreeEnabled
            ? "Administrator switched the payment gateway to Cashfree Checkout. Your entered details are preserved—please click Proceed to Payment to continue."
            : "Administrator switched the payment gateway to PhonePe QR Code Payment. Please complete the QR payment proof below and click Submit Registration."
        );
        return;
      }

      setSubmitStage("Validating registration details...");
      const uniqueRes = await fetch("/api/register/check-unique", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mobile: form.mobile.trim(),
          email: form.email.trim(),
          linkedin_url: form.linkedin_url.trim(),
          github_url: form.github_url.trim(),
          ...(!useCashfree && upiUtr.trim() ? { upi_utr: upiUtr.trim() } : {}),
        }),
      });

      if (uniqueRes.ok) {
        const uniqueData = (await uniqueRes.json()) as {
          ok?: boolean;
          resumable?: boolean;
          duplicates?: Partial<Record<UniqueFieldKey, string>>;
        };
        if (uniqueData.resumable) {
          setDuplicateErrors({});
          if (useCashfree) {
            setResumeNotice(
              "Found an existing registration with pending payment. Resuming your checkout..."
            );
          }
        } else if (
          uniqueData.duplicates &&
          Object.keys(uniqueData.duplicates).length > 0
        ) {
          setDuplicateErrors(uniqueData.duplicates);
          setServerError(
            Object.values(uniqueData.duplicates)[0] ||
              "Some entered details are already registered."
          );
          return;
        }
      }

      setSubmitStage(
        useCashfree
          ? "Saving registration & uploading resume..."
          : "Submitting registration & payment proof..."
      );

      const data = new FormData();
      data.append("payment_channel", useCashfree ? "CASHFREE" : "MANUAL_QR");
      data.append("student_name", form.student_name.trim());
      data.append("college_name", form.college_name.trim());
      data.append("branch", form.branch);
      data.append("internship_course", form.internship_course);
      data.append("mobile", form.mobile.trim());
      data.append("email", form.email.trim());
      data.append("password", password);
      data.append("confirm_password", confirmPassword);
      data.append("linkedin_url", form.linkedin_url.trim());
      data.append("github_url", form.github_url.trim());
      data.append("technical_skills", JSON.stringify(form.technical_skills));
      data.append("resume", resumeFile);

      if (!useCashfree && screenshotFile) {
        data.append("screenshot", screenshotFile);
        if (upiUtr.trim()) {
          data.append("upi_utr", upiUtr.trim());
        }
      }

      const regRes = await fetch("/api/register", {
        method: "POST",
        body: data,
      });

      const rawText = await regRes.text();
      let regBody: {
        error?: string;
        message?: string;
        checkoutId?: string;
        studentId?: string;
        id?: string;
        recoveredOrderId?: string;
        gatewayChanged?: boolean;
        gatewayConfig?: PublicPaymentGatewayConfig;
        registrationClosed?: boolean;
        registrationStatusData?: PublicRegistrationStatus | null;
        fieldErrors?: ValidationErrors;
      } = {};
      try {
        regBody = rawText ? JSON.parse(rawText) : {};
      } catch {
        regBody = {};
      }

      if (regBody.gatewayConfig) {
        applyLatestGatewayConfig(regBody.gatewayConfig, false);
      }
      if (regBody.gatewayChanged) {
        setGatewaySwitchNotice(
          regBody.error ||
            "The active payment gateway was updated. Your form details are preserved—please review and submit again."
        );
        return;
      }

      if (regBody.registrationStatusData) {
        setRegStatus(regBody.registrationStatusData);
      }

      if (regBody.recoveredOrderId) {
        try {
          window.sessionStorage.removeItem(REG_DRAFT_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        window.location.href = `/payment/success?order_id=${encodeURIComponent(
          regBody.recoveredOrderId
        )}`;
        return;
      }

      if (!regRes.ok) {
        if (regRes.status === 413) {
          setServerError(
            "Uploaded files exceed the server payload limit. Please use smaller files and try again."
          );
          return;
        }

        if (regBody.registrationClosed) {
          void refreshRegistrationStatus();
        }

        if (regBody.fieldErrors) {
          const nextDups: Partial<Record<UniqueFieldKey, string>> = {};
          if (regBody.fieldErrors.mobile) nextDups.mobile = regBody.fieldErrors.mobile;
          if (regBody.fieldErrors.email) nextDups.email = regBody.fieldErrors.email;
          if (regBody.fieldErrors.linkedin_url) {
            nextDups.linkedin_url = regBody.fieldErrors.linkedin_url;
          }
          if (regBody.fieldErrors.github_url) {
            nextDups.github_url = regBody.fieldErrors.github_url;
          }
          if (regBody.fieldErrors.upi_utr) {
            nextDups.upi_utr = regBody.fieldErrors.upi_utr;
          }
          if (Object.keys(nextDups).length > 0) {
            setDuplicateErrors((prev) => ({ ...prev, ...nextDups }));
          }
          if (regBody.fieldErrors.resume) {
            setResumeError(regBody.fieldErrors.resume);
          }
          if (regBody.fieldErrors.screenshot) {
            setScreenshotError(regBody.fieldErrors.screenshot);
          }
          if (regBody.fieldErrors.password) {
            setServerPasswordError(regBody.fieldErrors.password);
          }
          if (regBody.fieldErrors.confirm_password) {
            setServerConfirmPasswordError(regBody.fieldErrors.confirm_password);
          }
        }

        setServerError(
          regBody.error ||
            "Unable to save registration. Please check your details."
        );
        return;
      }

      // Manual QR flow completes here with pending verification message
      if (!useCashfree) {
        setManualSuccessMessage(
          regBody.message ||
            "Registration Successful! Your registration has been submitted successfully. Please sign in to your student account to check your payment verification and enrollment status."
        );
        setForm(INITIAL_FORM);
        setPassword("");
        setConfirmPassword("");
        setPasswordTouched(false);
        setConfirmPasswordTouched(false);
        setShowPassword(false);
        setShowConfirmPassword(false);
        setServerPasswordError(null);
        setServerConfirmPasswordError(null);
        setBranchSelection("");
        setCustomBranch("");
        setTouched({});
        setDuplicateErrors({});
        latestCheckedValueRef.current = {};
        setResumeFile(null);
        setResumeError(null);
        if (resumeInputRef.current) resumeInputRef.current.value = "";
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        setScreenshotFile(null);
        setScreenshotError(null);
        setUpiUtr("");
        setUtrTouched(false);
        if (screenshotInputRef.current) screenshotInputRef.current.value = "";
        try {
          window.sessionStorage.removeItem(REG_DRAFT_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        void refreshRegistrationStatus();
        return;
      }

      // Cashfree Hosted Checkout flow (uses temporary checkoutId before payment succeeds)
      const checkoutId = regBody.checkoutId;
      const studentId = regBody.studentId || regBody.id;
      if (!checkoutId && !studentId) {
        setServerError(
          "Temporary registration session could not be initialized."
        );
        return;
      }

      try {
        window.sessionStorage.setItem(
          REG_DRAFT_STORAGE_KEY,
          JSON.stringify({
            form: {
              ...form,
              internship_course: DEFAULT_INTERNSHIP_COURSE,
            },
            branchSelection,
            customBranch,
          })
        );
      } catch {
        // ignore storage quota errors
      }

      setSubmitStage("Creating Cashfree payment session...");
      const orderRes = await fetch("/api/payment/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkoutId ? { checkoutId } : { studentId }),
      });

      const orderBody = (await orderRes.json().catch(() => ({}))) as {
        orderId?: string;
        paymentSessionId?: string;
        recoveredOrderId?: string;
        alreadyCompleted?: boolean;
        gatewayChanged?: boolean;
        gatewayConfig?: PublicPaymentGatewayConfig;
        error?: string;
      };

      if (orderBody.gatewayConfig) {
        applyLatestGatewayConfig(orderBody.gatewayConfig, false);
      }
      if (orderBody.gatewayChanged) {
        setGatewaySwitchNotice(
          orderBody.error ||
            "The active payment gateway was changed before checkout initialization. Please review the updated payment section."
        );
        return;
      }

      if (orderBody.recoveredOrderId) {
        try {
          window.sessionStorage.removeItem(REG_DRAFT_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        window.location.href = `/payment/success?order_id=${encodeURIComponent(
          orderBody.recoveredOrderId
        )}`;
        return;
      }

      if (!orderRes.ok || !orderBody.paymentSessionId || !orderBody.orderId) {
        setServerError(
          orderBody.error ||
            "Your details were retained temporarily, but payment could not be initialized. Please click Proceed to Payment to retry."
        );
        return;
      }

      setSubmitStage("Redirecting to Cashfree Checkout...");
      const cashfreeMode =
        process.env.NEXT_PUBLIC_CASHFREE_MODE === "production"
          ? "production"
          : "sandbox";

      const cashfree = await load({ mode: cashfreeMode });
      if (!cashfree) {
        setServerError(
          "Unable to load Cashfree Checkout SDK. Please refresh and try again."
        );
        return;
      }

      keepTransactionLockAfterRedirect = true;
      const checkoutResult = await cashfree.checkout({
        paymentSessionId: orderBody.paymentSessionId,
        redirectTarget: "_self",
      });

      if (checkoutResult?.error) {
        window.location.href = `/payment/result?order_id=${encodeURIComponent(
          orderBody.orderId
        )}`;
        return;
      }
    } catch {
      keepTransactionLockAfterRedirect = false;
      setServerError(
        "Network error while submitting registration. Please try again."
      );
    } finally {
      if (!keepTransactionLockAfterRedirect) {
        window.__perfionixCheckoutInProgress = false;
      }
      setIsSubmitting(false);
      setSubmitStage(null);
    }
  };

  if (manualSuccessMessage) {
    return (
      <div className="rounded-3xl border border-emerald-400/35 bg-emerald-950/20 p-8 text-center shadow-xl">
        <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-400" />
        <h2 className="mt-4 text-2xl font-bold text-white">
          Registration Successful!
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-base text-slate-100">
          {manualSuccessMessage}
        </p>
        <p className="mt-3 text-xs font-medium text-amber-300">
          Redirecting you to Student Sign In...
        </p>
        <div className="mt-6 flex justify-center">
          <Link
            href="/student/login?registered=1"
            className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-[0_0_24px_rgba(250,204,21,0.28)] transition hover:brightness-105"
          >
            Sign In to Your Student Account
          </Link>
        </div>
        <p className="mt-4 text-xs text-slate-400">
          For any queries, contact {PROGRAM_CONFIG.contact.phone} or{" "}
          {PROGRAM_CONFIG.contact.email}.
        </p>
      </div>
    );
  }

  const nameError = getFieldError("student_name");
  const collegeError = getFieldError("college_name");
  const branchError = getFieldError("branch");
  const courseError = getFieldError("internship_course");
  const mobileError = getFieldError("mobile");
  const emailError = getFieldError("email");
  const linkedinError = getFieldError("linkedin_url");
  const githubError = getFieldError("github_url");
  const skillsError = getFieldError("technical_skills");

  const passwordError =
    ((passwordTouched || password.length > 0) && passwordValidationError) ||
    serverPasswordError ||
    undefined;
  const confirmPasswordError =
    ((confirmPasswordTouched || confirmPassword.length > 0) &&
      confirmValidationError) ||
    serverConfirmPasswordError ||
    undefined;
  const passwordsMatch =
    confirmPassword.length > 0 && confirmPassword === password && !confirmValidationError;

  const passwordRequirements = [
    { label: "Minimum 8 characters", met: passwordEval.minLength },
    { label: "At least one uppercase letter (A–Z)", met: passwordEval.hasUppercase },
    { label: "At least one lowercase letter (a–z)", met: passwordEval.hasLowercase },
    { label: "At least one numeric digit (0–9)", met: passwordEval.hasDigit },
    {
      label: "At least one special character (@, #, $, %, &, !, etc.)",
      met: passwordEval.hasSpecial,
    },
    { label: "No whitespace allowed", met: passwordEval.noWhitespace },
  ];

  const isLiveTestMode =
    process.env.NEXT_PUBLIC_LIVE_PAYMENT_TEST_MODE === "true";
  const cashfreeModeLabel = isLiveTestMode
    ? "Live Payment Testing"
    : process.env.NEXT_PUBLIC_CASHFREE_MODE === "production"
      ? "Live Checkout"
      : "Sandbox Mode";

  const filledPercentage = Math.min(
    100,
    Math.round((regStatus.registeredCount / Math.max(1, regStatus.maxLimit)) * 100)
  );
  const countdown = formatCountdownParts(regStatus.nextOpenAt, nowMs);

  if (!regStatus.isOpen) {
    return (
      <div className="mx-auto max-w-3xl rounded-3xl border border-amber-400/25 bg-[#0b1120]/95 p-7 text-center shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] transition-all duration-300 sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/10 text-rose-300">
          <Lock className="h-8 w-8" />
        </div>

        <p className="mt-4 font-mono text-xs font-semibold uppercase tracking-[0.22em] text-amber-300">
          {regStatus.cycleName} · First Come, First Serve
        </p>
        <h2
          className="mt-2 bg-gradient-to-b from-white to-slate-300 bg-clip-text text-2xl font-bold text-transparent sm:text-4xl"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Registration Closed
        </h2>

        <p className="mx-auto mt-4 max-w-xl text-base font-medium text-slate-100 sm:text-lg">
          {regStatus.isFull
            ? `All ${regStatus.maxLimit} seats for the current training batch have been filled.`
            : "Registration for the current training batch is currently closed."}
        </p>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
          Thank you for your overwhelming response and interest in Perfionix AI.
        </p>

        {/* Live Seat Summary Pill */}
        <div className="mx-auto mt-6 inline-flex flex-wrap items-center justify-center gap-4 rounded-2xl border border-white/10 bg-slate-950/75 px-5 py-3 text-xs text-slate-300">
          <span>
            Total Seats: <strong className="text-white">{regStatus.maxLimit}</strong>
          </span>
          <span className="h-3.5 w-px bg-white/15" />
          <span>
            Registered: <strong className="text-amber-300">{regStatus.registeredCount}</strong>
          </span>
          <span className="h-3.5 w-px bg-white/15" />
          <span>
            Available: <strong className="text-rose-400">{regStatus.availableSeats}</strong>
          </span>
        </div>

        {/* Next Registration Opening (IST) + Countdown */}
        <div className="mt-8 rounded-2xl border border-cyan-400/25 bg-cyan-950/20 p-5 sm:p-6">
          {regStatus.nextOpenAt && regStatus.nextOpenAtIst ? (
            <>
              <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <CalendarClock className="h-4 w-4" />
                <span>Next Registration Opens On</span>
              </div>
              <p className="mt-2 text-base font-bold text-white sm:text-lg">
                Next Registration Opens On: {regStatus.nextOpenAtIst}
              </p>

              {countdown ? (
                <div
                  className="mx-auto mt-5 grid max-w-md grid-cols-4 gap-2.5 sm:gap-3"
                  aria-label="Countdown to next registration opening"
                >
                  {[
                    { label: "Days", value: countdown.days },
                    { label: "Hours", value: countdown.hours },
                    { label: "Mins", value: countdown.minutes },
                    { label: "Secs", value: countdown.seconds },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="rounded-xl border border-white/12 bg-slate-950/90 px-2 py-3"
                    >
                      <p className="font-mono text-2xl font-bold text-amber-300 sm:text-3xl">
                        {String(unit.value).padStart(2, "0")}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {unit.label}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-400">
                  Calculating live IST countdown...
                </p>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 text-sm text-slate-200">
              <Clock className="h-5 w-5 text-amber-300" />
              <p className="font-medium">
                Next registration date will be announced soon.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 transition-all duration-300">
      {/* Live Seat Availability Bar (FCFS) */}
      <div className="rounded-3xl border border-slate-800 bg-[#0b1120]/95 p-5 shadow-lg sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-300/12 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Users className="h-3.5 w-3.5" />
              <span>First Come, First Serve</span>
            </span>
            <span className="text-xs font-medium text-slate-400">
              {regStatus.cycleName} · Live Seat Availability
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
            <span className="text-slate-300">
              Total Seats:{" "}
              <strong className="font-bold text-white">{regStatus.maxLimit}</strong>
            </span>
            <span className="text-slate-300">
              Registered Students:{" "}
              <strong className="font-bold text-cyan-300">
                {regStatus.registeredCount}
              </strong>
            </span>
            <span className="text-slate-300">
              Available Seats:{" "}
              <strong
                className={`font-bold ${
                  regStatus.availableSeats <= 3
                    ? "text-amber-300"
                    : "text-emerald-400"
                }`}
              >
                {regStatus.availableSeats}
              </strong>
            </span>
          </div>
        </div>

        {/* Seat Availability Progress Bar */}
        <div
          className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-white/10"
          role="progressbar"
          aria-valuenow={regStatus.registeredCount}
          aria-valuemin={0}
          aria-valuemax={regStatus.maxLimit}
          aria-label="Seat availability progress"
        >
          <div
            style={{ width: `${filledPercentage}%` }}
            className={`h-full rounded-full transition-all duration-500 ${
              regStatus.availableSeats <= 3
                ? "bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400"
                : "bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-300"
            }`}
          />
        </div>

        {regStatus.lowSeatWarning ? (
          <div
            role="status"
            className="mt-3.5 flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/12 px-4 py-2.5 text-xs font-semibold text-amber-200 sm:text-sm"
          >
            <Flame className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Hurry! Only a few seats remaining. Register now to secure your spot.
            </span>
          </div>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-8">
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Student Details + Mandatory Resume Upload */}
        <div className="space-y-5 rounded-3xl border border-slate-800 bg-[#0b1120]/95 p-6 sm:p-8 lg:col-span-7">
          <h2 className="text-xl font-bold text-white">Student Details</h2>

          {/* 1. Student Name */}
          <div>
            <label htmlFor="student_name" className="block text-sm font-medium text-slate-200">
              1. Student Name <span className="text-rose-400">*</span>
            </label>
            <input
              id="student_name"
              name="student_name"
              type="text"
              required
              value={form.student_name}
              onChange={(e) => handleFieldChange("student_name", e.target.value)}
              onBlur={() => handleBlur("student_name")}
              placeholder="e.g. Aarav Sharma"
              aria-invalid={Boolean(nameError)}
              className={inputClass(Boolean(nameError))}
            />
            {nameError ? (
              <p className="mt-1 text-xs text-rose-400">{nameError}</p>
            ) : null}
          </div>

          {/* 2. Mobile Number */}
          <div>
            <label htmlFor="mobile" className="block text-sm font-medium text-slate-200">
              2. Mobile Number <span className="text-rose-400">*</span>
            </label>
            <input
              id="mobile"
              name="mobile"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              required
              value={form.mobile}
              onChange={(e) => handleFieldChange("mobile", e.target.value)}
              onBlur={() => handleBlur("mobile")}
              placeholder="10-digit mobile"
              aria-invalid={Boolean(mobileError)}
              className={inputClass(Boolean(mobileError))}
            />
            {mobileError ? (
              <p className="mt-1 text-xs text-rose-400">{mobileError}</p>
            ) : null}
          </div>

          {/* 3. Email Address */}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-200">
              3. Email Address <span className="text-rose-400">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              value={form.email}
              onChange={(e) => handleFieldChange("email", e.target.value)}
              onBlur={() => handleBlur("email")}
              placeholder="student@college.edu"
              aria-invalid={Boolean(emailError)}
              className={inputClass(Boolean(emailError))}
            />
            {emailError ? (
              <p className="mt-1 text-xs text-rose-400">{emailError}</p>
            ) : null}
          </div>

          {/* 4. Create Password */}
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-200">
              4. Create Password <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setServerPasswordError(null);
                  setServerConfirmPasswordError(null);
                  setServerError(null);
                }}
                onBlur={() => setPasswordTouched(true)}
                placeholder="Create a strong password"
                aria-invalid={Boolean(passwordError)}
                className={`${inputClass(Boolean(passwordError))} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {passwordError ? (
              <p className="mt-1 text-xs text-rose-400">{passwordError}</p>
            ) : null}

            {/* Real-Time Password Strength Indicator & Checklist */}
            <div className="mt-2.5 rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-400">Password Strength</span>
                <span
                  className={`font-semibold ${
                    password.length === 0
                      ? "text-slate-500"
                      : passwordEval.strength === "Strong"
                        ? "text-emerald-400"
                        : passwordEval.strength === "Medium"
                          ? "text-amber-300"
                          : "text-rose-400"
                  }`}
                >
                  {password.length === 0 ? "Weak" : passwordEval.strength}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5" aria-hidden="true">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    password.length === 0
                      ? "bg-slate-800"
                      : passwordEval.strength === "Strong"
                        ? "bg-emerald-400"
                        : passwordEval.strength === "Medium"
                          ? "bg-amber-400"
                          : "bg-rose-500"
                  }`}
                />
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    password.length === 0 || passwordEval.strength === "Weak"
                      ? "bg-slate-800"
                      : passwordEval.strength === "Strong"
                        ? "bg-emerald-400"
                        : "bg-amber-400"
                  }`}
                />
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    passwordEval.strength === "Strong"
                      ? "bg-emerald-400"
                      : "bg-slate-800"
                  }`}
                />
              </div>

              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {passwordRequirements.map((req) => {
                  const showFail =
                    !req.met && (password.length > 0 || passwordTouched);
                  return (
                    <li
                      key={req.label}
                      className={`flex items-center gap-1.5 text-[11px] leading-snug ${
                        req.met
                          ? "text-emerald-400"
                          : showFail
                            ? "text-rose-400"
                            : "text-slate-400"
                      }`}
                    >
                      {req.met ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : showFail ? (
                        <X className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="mx-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-slate-600"
                        />
                      )}
                      <span>{req.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {/* 5. Confirm Password */}
          <div>
            <label
              htmlFor="confirm_password"
              className="block text-sm font-medium text-slate-200"
            >
              5. Confirm Password <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <input
                id="confirm_password"
                name="confirm_password"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setServerConfirmPasswordError(null);
                  setServerError(null);
                }}
                onBlur={() => setConfirmPasswordTouched(true)}
                placeholder="Re-enter your password"
                aria-invalid={Boolean(confirmPasswordError)}
                className={`${inputClass(Boolean(confirmPasswordError))} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword
                    ? "Hide confirm password"
                    : "Show confirm password"
                }
                className="absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {confirmPasswordError ? (
              <p className="mt-1 text-xs text-rose-400">{confirmPasswordError}</p>
            ) : passwordsMatch ? (
              <p className="mt-1 flex items-center gap-1 text-xs text-emerald-400">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>Passwords match</span>
              </p>
            ) : null}
          </div>

          {/* 6. College Name */}
          <div>
            <label htmlFor="college_name" className="block text-sm font-medium text-slate-200">
              6. College Name <span className="text-rose-400">*</span>
            </label>
            <input
              id="college_name"
              name="college_name"
              type="text"
              required
              value={form.college_name}
              onChange={(e) => handleFieldChange("college_name", e.target.value)}
              onBlur={() => handleBlur("college_name")}
              placeholder="e.g. XYZ Institute of Technology"
              aria-invalid={Boolean(collegeError)}
              className={inputClass(Boolean(collegeError))}
            />
            {collegeError ? (
              <p className="mt-1 text-xs text-rose-400">{collegeError}</p>
            ) : null}
          </div>

          {/* 7. Branch */}
          <div>
            <label htmlFor="branch" className="block text-sm font-medium text-slate-200">
              7. Branch <span className="text-rose-400">*</span>
            </label>
            <select
              id="branch"
              name="branch"
              required
              value={branchSelection}
              onChange={(e) => {
                const val = e.target.value;
                setBranchSelection(val);
                if (val === "Other") {
                  handleFieldChange("branch", customBranch);
                } else {
                  handleFieldChange("branch", val);
                }
              }}
              onBlur={() => handleBlur("branch")}
              aria-invalid={Boolean(branchError)}
              className={inputClass(Boolean(branchError))}
            >
              <option value="">Select Branch</option>
              {BRANCH_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            {branchSelection === "Other" ? (
              <input
                id="custom_branch"
                name="custom_branch"
                type="text"
                required
                value={customBranch}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomBranch(val);
                  handleFieldChange("branch", val);
                }}
                onBlur={() => handleBlur("branch")}
                placeholder="Enter your branch (e.g. Mechanical, Civil, BCA)"
                aria-invalid={Boolean(branchError)}
                className={`mt-2.5 w-full rounded-xl border bg-slate-950/90 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none ${
                  branchError
                    ? "border-rose-500 focus:border-rose-400"
                    : "border-slate-700 focus:border-cyan-400"
                }`}
              />
            ) : null}
            {branchError ? (
              <p className="mt-1 text-xs text-rose-400">{branchError}</p>
            ) : null}
          </div>

          {/* 8. LinkedIn URL */}
          <div>
            <label htmlFor="linkedin_url" className="block text-sm font-medium text-slate-200">
              8. LinkedIn URL{" "}
              <span className="text-xs font-normal text-slate-400">(Optional)</span>
            </label>
            <input
              id="linkedin_url"
              name="linkedin_url"
              type="url"
              value={form.linkedin_url}
              onChange={(e) => handleFieldChange("linkedin_url", e.target.value)}
              onBlur={() => handleBlur("linkedin_url")}
              placeholder="https://www.linkedin.com/in/your-profile"
              aria-invalid={Boolean(linkedinError)}
              className={inputClass(Boolean(linkedinError))}
            />
            {linkedinError ? (
              <p className="mt-1 text-xs text-rose-400">{linkedinError}</p>
            ) : null}
          </div>

          {/* 9. GitHub URL */}
          <div>
            <label htmlFor="github_url" className="block text-sm font-medium text-slate-200">
              9. GitHub URL{" "}
              <span className="text-xs font-normal text-slate-400">(Optional)</span>
            </label>
            <input
              id="github_url"
              name="github_url"
              type="url"
              value={form.github_url}
              onChange={(e) => handleFieldChange("github_url", e.target.value)}
              onBlur={() => handleBlur("github_url")}
              placeholder="https://github.com/your-username"
              aria-invalid={Boolean(githubError)}
              className={inputClass(Boolean(githubError))}
            />
            {githubError ? (
              <p className="mt-1 text-xs text-rose-400">{githubError}</p>
            ) : null}
          </div>

          {/* 10. Technical Skills */}
          <div>
            <span className="block text-sm font-medium text-slate-200">
              10. Technical Skills (select at least 1) <span className="text-rose-400">*</span>
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {TECHNICAL_SKILL_OPTIONS.map((skill) => {
                const selected = form.technical_skills.includes(skill);
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => toggleSkill(skill)}
                    aria-pressed={selected}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                      selected
                        ? "border-cyan-400 bg-cyan-400/20 text-cyan-200"
                        : skillsError
                          ? "border-rose-500/60 bg-slate-950/80 text-slate-300 hover:border-rose-400"
                          : "border-slate-700 bg-slate-950/80 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {skill}
                  </button>
                );
              })}
            </div>
            {skillsError ? (
              <p className="mt-1.5 text-xs text-rose-400">{skillsError}</p>
            ) : null}
          </div>

          {/* 11. Course for Internship (Read-only fixed AI/ML) */}
          <div>
            <label
              htmlFor="internship_course_display"
              className="block text-sm font-medium text-slate-200"
            >
              11. Course for Internship <span className="text-rose-400">*</span>
            </label>
            <input
              id="internship_course_display"
              type="text"
              readOnly
              aria-readonly="true"
              value={DEFAULT_INTERNSHIP_COURSE_LABEL}
              className="mt-1.5 w-full cursor-not-allowed rounded-xl border border-slate-700/80 bg-slate-950/75 px-4 py-2.5 text-sm font-medium text-slate-200 focus:border-slate-600 focus:outline-none"
            />
            <input type="hidden" name="internship_course" value={form.internship_course} />
            {courseError ? (
              <p className="mt-1 text-xs text-rose-400">{courseError}</p>
            ) : null}
          </div>

          {/* 12. Upload Resume* */}
          <div>
            <label htmlFor="resume" className="block text-sm font-medium text-slate-200">
              12. Upload Resume <span className="text-rose-400">*</span>
            </label>
            <p className="mt-0.5 text-xs text-slate-400">
              Mandatory · PDF, DOC, or DOCX · Maximum 5 MB
            </p>

            <input
              ref={resumeInputRef}
              id="resume"
              name="resume"
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleResumeChange}
              className="sr-only"
            />

            {!resumeFile ? (
              <label
                htmlFor="resume"
                className={`mt-2.5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-slate-950/70 px-4 py-6 text-center transition ${
                  resumeError
                    ? "border-rose-500/80 hover:border-rose-400"
                    : "border-slate-700 hover:border-cyan-400/60"
                }`}
              >
                <FileText className="h-8 w-8 text-cyan-400" />
                <span className="mt-2 text-sm font-medium text-slate-200">
                  Click to upload your resume
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  PDF, DOC, or DOCX up to 5 MB
                </span>
              </label>
            ) : (
              <div className="mt-2.5 flex flex-col gap-3 rounded-2xl border border-cyan-400/35 bg-slate-950/85 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10 text-xs font-bold text-cyan-300">
                    {getFileExtensionLabel(resumeFile.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">
                      {resumeFile.name}
                    </p>
                    <p className="text-xs text-slate-400">
                      {formatFileSize(resumeFile.size)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReplaceResume}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Replace</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveResume}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            )}

            {resumeError ? (
              <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs text-rose-400">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{resumeError}</span>
              </p>
            ) : null}
          </div>
        </div>

        {/* Right: Payment Section (Backend-controlled: Manual QR by default or Cashfree) */}
        <div className="space-y-6 lg:col-span-5">
          {!useCashfree ? (
            /* MANUAL QR CODE PAYMENT (DEFAULT / PRIMARY) */
            <div className="space-y-6 transition-all duration-300">
              {/* Scan & Pay QR Card */}
              <div className="rounded-3xl border border-slate-800 bg-[#0b1120]/95 p-6 text-center sm:p-7">
                <div className="flex items-center justify-center gap-2">
                  <QrCode className="h-5 w-5 text-amber-300" />
                  <h2 className="text-xl font-bold text-white">Scan &amp; Pay</h2>
                </div>

                {/* Total Payable Pricing Display */}
                <div className="mt-3 flex flex-col items-center gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-center gap-2">
                    {showPromoDiscount ? (
                      <span
                        className="text-sm font-medium text-slate-400 line-through sm:text-base"
                        aria-label={`Original price ${originalPriceDisplay}`}
                      >
                        {originalPriceDisplay}
                      </span>
                    ) : null}
                    <span className="text-3xl font-bold leading-none text-amber-300">
                      {finalPayableDisplay}
                    </span>
                  </div>
                  {showPromoDiscount ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {activePricing.discountPercentage > 0 ? (
                        <span className="inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                          {activePricing.discountPercentage}% OFF
                        </span>
                      ) : null}
                      {activePricing.savingsAmount > 0 ? (
                        <span className="text-xs font-medium text-emerald-400">
                          You save {savingsDisplay}
                        </span>
                      ) : null}
                      {activePricing.marketingLabel ? (
                        <span className="inline-flex items-center rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200">
                          {activePricing.marketingLabel}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="mx-auto mt-4 flex max-w-[260px] items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-black p-1.5 shadow-lg">
                  <Image
                    src={PROGRAM_CONFIG.paymentQrUrl}
                    alt="PhonePe UPI Payment QR Code"
                    width={260}
                    height={480}
                    className="h-auto w-full rounded-xl object-contain"
                    unoptimized
                  />
                </div>

                <p className="mt-4 text-xs leading-relaxed text-slate-300">
                  Scan the QR code using your UPI application, complete the payment of{" "}
                  {finalPayableDisplay}, and upload your payment screenshot for
                  verification.
                </p>
              </div>

              {/* Payment Screenshot Upload & Optional UTR */}
              <div className="space-y-5 rounded-3xl border border-slate-800 bg-[#0b1120]/95 p-6">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Upload Payment Screenshot{" "}
                    <span className="text-rose-400">*</span>
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Mandatory · JPG, JPEG, PNG, or WEBP · Maximum 5 MB
                  </p>

                  <input
                    ref={screenshotInputRef}
                    id="screenshot"
                    name="screenshot"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handleScreenshotChange}
                    className="sr-only"
                  />

                  {!previewUrl ? (
                    <label
                      htmlFor="screenshot"
                      className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-slate-950/70 px-4 py-8 text-center transition ${
                        screenshotError
                          ? "border-rose-500/80 hover:border-rose-400"
                          : "border-slate-700 hover:border-cyan-400/60"
                      }`}
                    >
                      <UploadCloud className="h-9 w-9 text-cyan-400" />
                      <span className="mt-2 text-sm font-medium text-slate-200">
                        Click to upload payment screenshot
                      </span>
                      <span className="mt-1 text-xs text-slate-500">
                        JPG, JPEG, PNG, WEBP up to 5 MB
                      </span>
                    </label>
                  ) : (
                    <div className="mt-3 space-y-3">
                      <div className="relative overflow-hidden rounded-2xl border border-cyan-400/35 bg-slate-950 p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previewUrl}
                          alt="Uploaded payment screenshot preview"
                          className="mx-auto max-h-60 w-auto rounded-xl object-contain"
                        />
                      </div>
                      <div className="flex flex-col gap-2 text-xs text-slate-300 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-white">
                            {screenshotFile?.name}
                          </p>
                          {screenshotFile ? (
                            <p className="text-[11px] text-slate-400">
                              {formatFileSize(screenshotFile.size)}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={handleReplaceScreenshot}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Replace</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveScreenshot}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-medium text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {screenshotError ? (
                    <p
                      role="alert"
                      className="mt-3 flex items-center gap-1.5 text-xs text-rose-400"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{screenshotError}</span>
                    </p>
                  ) : null}
                </div>

                {/* Mandatory UPI Transaction ID / UTR */}
                <div>
                  <label
                    htmlFor="upi_utr"
                    className="block text-sm font-medium text-slate-200"
                  >
                    UPI Transaction ID / UTR Number{" "}
                    <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="upi_utr"
                    name="upi_utr"
                    type="text"
                    required={!useCashfree}
                    value={upiUtr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUpiUtr(val);
                      setServerError(null);
                      latestCheckedValueRef.current.upi_utr = val;
                      setDuplicateErrors((prev) => {
                        if (!prev.upi_utr) return prev;
                        const next = { ...prev };
                        delete next.upi_utr;
                        return next;
                      });
                    }}
                    onBlur={() => {
                      setUtrTouched(true);
                      if (upiUtr.trim() && isValidUpiUtr(upiUtr)) {
                        void checkUniqueField("upi_utr", upiUtr);
                      }
                    }}
                    placeholder="e.g. 412345678901"
                    aria-invalid={Boolean(activeUtrError)}
                    className={inputClass(Boolean(activeUtrError))}
                  />
                  {activeUtrError ? (
                    <p className="mt-1 text-xs text-rose-400">{activeUtrError}</p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            /* CASHFREE PAYMENT GATEWAY (SECONDARY / TOGGLE ON) */
            <div className="rounded-3xl border border-slate-800 bg-[#0b1120]/95 p-6 transition-all duration-300 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-300/10 text-amber-300">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">Payment Summary</h2>
                    <p className="text-xs text-slate-400">
                      Cashfree Secure Checkout · {cashfreeModeLabel}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-3.5 rounded-2xl border border-white/10 bg-slate-950/75 p-4 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <span className="shrink-0 text-slate-400">Program</span>
                  <span className="max-w-[68%] break-words text-right font-medium text-white">
                    {PROGRAM_CONFIG.title}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-400">Duration</span>
                  <span className="font-medium text-slate-200">
                    {PROGRAM_CONFIG.duration}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-400">Mode</span>
                  <span className="font-medium text-slate-200">
                    {PROGRAM_CONFIG.mode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-400">Currency</span>
                  <span className="font-medium text-slate-200">INR</span>
                </div>

                <div className="border-t border-white/10 pt-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <span className="pt-1 font-semibold text-slate-200">
                      Total Payable
                    </span>
                    <div className="flex flex-col items-end gap-1.5 text-right">
                      <div className="flex flex-wrap items-baseline justify-end gap-2">
                        {showPromoDiscount ? (
                          <span
                            className="text-sm font-medium text-slate-400 line-through sm:text-base"
                            aria-label={`Original price ${originalPriceDisplay}`}
                          >
                            {originalPriceDisplay}
                          </span>
                        ) : null}
                        <span className="text-2xl font-bold leading-none text-amber-300">
                          {finalPayableDisplay}
                        </span>
                      </div>
                      {showPromoDiscount ? (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {activePricing.discountPercentage > 0 ? (
                            <span className="inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                              {activePricing.discountPercentage}% OFF
                            </span>
                          ) : null}
                          {activePricing.savingsAmount > 0 ? (
                            <span className="text-xs font-medium text-emerald-400">
                              You save {savingsDisplay}
                            </span>
                          ) : null}
                          {activePricing.marketingLabel ? (
                            <span className="inline-flex items-center rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200">
                              {activePricing.marketingLabel}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>

              {isLiveTestMode ? (
                <div
                  role="note"
                  className="mt-4 rounded-2xl border border-amber-400/35 bg-amber-950/30 p-3.5 text-xs leading-relaxed text-amber-100"
                >
                  <p className="font-semibold text-amber-300">
                    Temporary Live Payment Testing Active
                  </p>
                  <p className="mt-1 text-amber-100/90">
                    Only <strong>₹1</strong> will be charged at Cashfree checkout
                    instead of the regular {finalPayableDisplay} program fee.
                    Restricted to authorized testers; ₹1 test payments do not confirm
                    regular paid student registrations.
                  </p>
                </div>
              ) : null}

              <div className="mt-5 space-y-2.5 rounded-2xl border border-cyan-400/20 bg-cyan-950/20 p-4 text-xs text-slate-300">
                <div className="flex items-center gap-2 font-semibold text-cyan-200">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-300" />
                  <span>Supported Payment Methods</span>
                </div>
                <p className="leading-relaxed text-slate-400">
                  Pay securely via UPI (GPay, PhonePe, Paytm, BHIM), Debit Cards,
                  Credit Cards, or NetBanking via Cashfree Hosted Checkout.
                </p>
                <div className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-400">
                  <Lock className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    Your registration will be confirmed automatically once Cashfree
                    verifies payment.
                  </span>
                </div>
              </div>
            </div>
          )}

          {gatewaySwitchNotice ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-amber-400/40 bg-amber-950/35 p-4 text-sm text-amber-200"
            >
              <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>{gatewaySwitchNotice}</span>
            </div>
          ) : null}

          {gatewaySyncStatus === "error" ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-950/40 p-4 text-sm text-amber-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  Unable to verify the latest payment gateway configuration. New payment
                  initiation is temporarily disabled—check your connection and retry.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void syncGatewayConfig({ showNotice: true })}
                className="shrink-0 rounded-lg border border-amber-300/40 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20"
              >
                Retry Sync
              </button>
            </div>
          ) : null}

          {resumeNotice ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-cyan-400/40 bg-cyan-950/35 p-4 text-sm text-cyan-200"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
              <span>{resumeNotice}</span>
            </div>
          ) : null}

          {serverError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{serverError}</span>
            </div>
          ) : null}

          {!useCashfree ? (
            <>
              <button
                type="submit"
                disabled={!canSubmitManual}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-4 text-base font-semibold text-slate-950 shadow-[0_0_25px_rgba(250,204,21,0.28)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>{submitStage || "Submitting Registration..."}</span>
                  </>
                ) : (
                  <span>Submit Registration</span>
                )}
              </button>
              {!canSubmitManual && !isSubmitting ? (
                <p className="text-center text-xs text-slate-400">
                  Complete all mandatory student fields, upload your resume, and attach
                  your payment screenshot to submit.
                </p>
              ) : null}
            </>
          ) : (
            <button
              type="submit"
              disabled={isSubmitting || gatewaySyncStatus === "error"}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-4 text-base font-semibold text-slate-950 shadow-[0_0_25px_rgba(250,204,21,0.28)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{submitStage || "Processing Payment..."}</span>
                </>
              ) : (
                <span>Proceed to Payment</span>
              )}
            </button>
          )}
        </div>
      </div>
    </form>
    </div>
  );
}
