"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Lock } from "lucide-react";

const inputClass =
  "mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-4 py-2.5 text-sm text-white placeholder-slate-500 transition focus:border-amber-300 focus:outline-none";

export function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/student/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "error", text: data?.error || "Unable to change password." });
        return;
      }
      setFeedback({ type: "ok", text: data?.message || "Password changed successfully." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setFeedback({ type: "error", text: "Network error. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-2xl border border-white/10 bg-[#090a0f]/80 p-5"
    >
      <div className="flex items-center gap-2">
        <Lock className="h-4 w-4 text-amber-300" />
        <div>
          <h3 className="text-sm font-bold text-white">Change Password</h3>
          <p className="text-xs text-slate-400">
            Use at least 8 characters with upper and lower case letters, a number and a symbol.
          </p>
        </div>
      </div>

      {feedback ? (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
            feedback.type === "ok"
              ? "border-emerald-400/35 bg-emerald-950/35 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/35 text-rose-200"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-xs font-medium text-slate-300">
          Current password
          <input
            type="password"
            autoComplete="current-password"
            className={inputClass}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
        </label>
        <label className="block text-xs font-medium text-slate-300">
          New password
          <input
            type="password"
            autoComplete="new-password"
            className={inputClass}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
        </label>
        <label className="block text-xs font-medium text-slate-300">
          Confirm new password
          <input
            type="password"
            autoComplete="new-password"
            className={inputClass}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
      >
        {saving ? "Saving..." : "Update Password"}
      </button>
    </form>
  );
}
