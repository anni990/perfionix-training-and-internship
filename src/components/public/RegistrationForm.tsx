"use client";

import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import { load } from "@cashfreepayments/cashfree-js";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FileText,
  Info,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  BRANCH_OPTIONS,
  INTERNSHIP_COURSE_OPTIONS,
  PROGRAM_CONFIG,
  TECHNICAL_SKILL_OPTIONS,
} from "@/config/program";
import {
  isValidUpiUtr,
  MISSING_RESUME_ERROR,
  MISSING_SCREENSHOT_ERROR,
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
  internship_course: "",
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtensionLabel(filename: string): string {
  const ext = filename.split(".").pop()?.trim().toUpperCase();
  return ext || "FILE";
}

export function RegistrationForm({
  cashfreeEnabled = false,
}: {
  cashfreeEnabled?: boolean;
}) {
  const [form, setForm] = useState<RegistrationPayload>(INITIAL_FORM);
  const [branchSelection, setBranchSelection] = useState<string>("");
  const [customBranch, setCustomBranch] = useState<string>("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [duplicateErrors, setDuplicateErrors] = useState<
    Partial<Record<UniqueFieldKey, string>>
  >({});

  // Payment method controlled by backend env (ENABLE_CASHFREE_PAYMENT)
  const useCashfree = cashfreeEnabled;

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
  const latestCheckedValueRef = useRef<Partial<Record<UniqueFieldKey, string>>>(
    {}
  );

  const fieldErrors: ValidationErrors = useMemo(
    () => validateRegistrationFields(form),
    [form]
  );

  const utrValidationError = useMemo(() => {
    return validateUpiUtr(upiUtr) ?? undefined;
  }, [upiUtr]);

  const activeUtrError =
    (utrTouched && utrValidationError) || duplicateErrors.upi_utr || undefined;

  const hasValidFields = Object.keys(fieldErrors).length === 0;
  const hasValidResume =
    resumeFile !== null && validateResumeMeta(resumeFile) === null;
  const hasValidScreenshot =
    screenshotFile !== null && validateScreenshotMeta(screenshotFile) === null;
  const hasValidUtr = !utrValidationError && !duplicateErrors.upi_utr;

  const canSubmitManual =
    hasValidFields &&
    hasValidResume &&
    hasValidScreenshot &&
    hasValidUtr &&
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
    setUtrTouched(true);

    const currentFieldErrors = validateRegistrationFields(form);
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
      resumeErr ||
      !resumeFile ||
      (!useCashfree && (screenshotErr || !screenshotFile || Boolean(utrValidationError)))
    ) {
      return;
    }

    setIsSubmitting(true);
    setSubmitStage("Validating registration details...");

    try {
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
        studentId?: string;
        id?: string;
        fieldErrors?: ValidationErrors;
      } = {};
      try {
        regBody = rawText ? JSON.parse(rawText) : {};
      } catch {
        regBody = {};
      }

      if (!regRes.ok) {
        if (regRes.status === 413) {
          setServerError(
            "Uploaded files exceed the server payload limit. Please use smaller files and try again."
          );
          return;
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
            "Registration submitted successfully. Your payment is pending verification. You will be notified once your payment is verified."
        );
        setForm(INITIAL_FORM);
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
        return;
      }

      // Cashfree Hosted Checkout flow
      const studentId = regBody.studentId || regBody.id;
      if (!studentId) {
        setServerError("Registration saved, but student reference was missing.");
        return;
      }

      setSubmitStage("Creating Cashfree payment session...");
      const orderRes = await fetch("/api/payment/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId }),
      });

      const orderBody = (await orderRes.json().catch(() => ({}))) as {
        orderId?: string;
        paymentSessionId?: string;
        error?: string;
      };

      if (!orderRes.ok || !orderBody.paymentSessionId || !orderBody.orderId) {
        setServerError(
          orderBody.error ||
            "Your registration was saved, but payment could not be initialized. Please click Proceed to Payment to retry."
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
      setServerError(
        "Network error while submitting registration. Please try again."
      );
    } finally {
      setIsSubmitting(false);
      setSubmitStage(null);
    }
  };

  if (manualSuccessMessage) {
    return (
      <div className="rounded-3xl border border-amber-400/35 bg-amber-950/20 p-8 text-center shadow-xl">
        <CheckCircle2 className="mx-auto h-14 w-14 text-amber-300" />
        <h2 className="mt-4 text-2xl font-bold text-white">
          Registration Submitted
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-base text-amber-100">
          {manualSuccessMessage}
        </p>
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

  const isLiveTestMode =
    process.env.NEXT_PUBLIC_LIVE_PAYMENT_TEST_MODE === "true";
  const cashfreeModeLabel = isLiveTestMode
    ? "Live Payment Testing"
    : process.env.NEXT_PUBLIC_CASHFREE_MODE === "production"
      ? "Live Checkout"
      : "Sandbox Mode";

  return (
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

          {/* 2. College Name */}
          <div>
            <label htmlFor="college_name" className="block text-sm font-medium text-slate-200">
              2. College Name <span className="text-rose-400">*</span>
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

          {/* 3. Branch & 4. Mobile */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="branch" className="block text-sm font-medium text-slate-200">
                3. Branch <span className="text-rose-400">*</span>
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
                <option value="">Select branch</option>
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

            <div>
              <label htmlFor="mobile" className="block text-sm font-medium text-slate-200">
                4. Mobile Number <span className="text-rose-400">*</span>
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
          </div>

          {/* 5. Email */}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-200">
              5. Email <span className="text-rose-400">*</span>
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

          {/* 6. LinkedIn URL */}
          <div>
            <label htmlFor="linkedin_url" className="block text-sm font-medium text-slate-200">
              6. LinkedIn URL{" "}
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

          {/* 7. GitHub URL */}
          <div>
            <label htmlFor="github_url" className="block text-sm font-medium text-slate-200">
              7. GitHub URL{" "}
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

          {/* 8. Technical Skills */}
          <div>
            <span className="block text-sm font-medium text-slate-200">
              8. Technical Skills (select at least 1) <span className="text-rose-400">*</span>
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

          {/* 9. Course for Internship */}
          <div>
            <label
              htmlFor="internship_course"
              className="block text-sm font-medium text-slate-200"
            >
              9. Course for Internship <span className="text-rose-400">*</span>
            </label>
            <select
              id="internship_course"
              name="internship_course"
              required
              value={form.internship_course}
              onChange={(e) => handleFieldChange("internship_course", e.target.value)}
              onBlur={() => handleBlur("internship_course")}
              aria-invalid={Boolean(courseError)}
              className={inputClass(Boolean(courseError))}
            >
              <option value="">Select course for internship</option>
              {INTERNSHIP_COURSE_OPTIONS.map((course) => (
                <option key={course} value={course}>
                  {course}
                </option>
              ))}
            </select>
            {courseError ? (
              <p className="mt-1 text-xs text-rose-400">{courseError}</p>
            ) : null}
          </div>

          {/* 10. Upload Resume* */}
          <div>
            <label htmlFor="resume" className="block text-sm font-medium text-slate-200">
              10. Upload Resume <span className="text-rose-400">*</span>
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
                    <span
                      className="text-sm font-medium text-slate-400 line-through sm:text-base"
                      aria-label="Original price ₹999"
                    >
                      ₹999
                    </span>
                    <span className="text-3xl font-bold leading-none text-amber-300">
                      {PROGRAM_CONFIG.feeDisplay}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <span className="inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                      50% OFF
                    </span>
                    <span className="text-xs font-medium text-emerald-400">
                      You save ₹500
                    </span>
                  </div>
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
                  {PROGRAM_CONFIG.feeDisplay}, and upload your payment screenshot for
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
                  <span className="text-slate-400">Program</span>
                  <span className="text-right font-medium text-white">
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
                        <span
                          className="text-sm font-medium text-slate-400 line-through sm:text-base"
                          aria-label="Original price ₹999"
                        >
                          ₹999
                        </span>
                        <span className="text-2xl font-bold leading-none text-amber-300">
                          {PROGRAM_CONFIG.feeDisplay}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <span className="inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                          50% OFF
                        </span>
                        <span className="text-xs font-medium text-emerald-400">
                          You save ₹500
                        </span>
                      </div>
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
                    instead of the regular {PROGRAM_CONFIG.feeDisplay} program fee.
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
              disabled={isSubmitting}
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
  );
}
