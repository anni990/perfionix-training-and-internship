"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, Save, X } from "lucide-react";
import {
  BRANCH_OPTIONS,
  INTERNSHIP_COURSE_OPTIONS,
  TECHNICAL_SKILL_OPTIONS,
} from "@/config/program";
import { ACADEMIC_YEAR_OPTIONS, type ValidationErrors } from "@/lib/validation";

export interface EditableStudent {
  id: string;
  student_name: string;
  college_name: string;
  branch: string;
  academic_year?: string | null;
  internship_course?: string | null;
  mobile: string;
  email: string;
  linkedin_url: string | null;
  github_url: string | null;
  technical_skills: string[];
}

export function EditStudentModal({
  student,
  onClose,
  onSaved,
}: {
  student: EditableStudent | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [studentName, setStudentName] = useState("");
  const [collegeName, setCollegeName] = useState("");
  const [branch, setBranch] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [internshipCourse, setInternshipCourse] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<ValidationErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!student) return;
    setStudentName(student.student_name);
    setCollegeName(student.college_name);
    setBranch(student.branch);
    setAcademicYear(student.academic_year ?? "");
    setInternshipCourse(student.internship_course ?? "");
    setMobile(student.mobile);
    setEmail(student.email);
    setLinkedinUrl(student.linkedin_url ?? "");
    setGithubUrl(student.github_url ?? "");
    setSkills(student.technical_skills);
    setFieldErrors({});
    setError(null);
  }, [student]);

  if (!student) return null;

  const inputClass = (hasErr: boolean) =>
    `mt-1 w-full rounded-xl border bg-[#090a0f] px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none ${
      hasErr
        ? "border-rose-500 focus:border-rose-400"
        : "border-white/10 focus:border-amber-300"
    }`;

  const toggleSkill = (skill: string) => {
    setSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);
    setFieldErrors({});

    try {
      const res = await fetch(`/api/admin/students/${student.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_name: studentName,
          college_name: collegeName,
          branch,
          academic_year: academicYear,
          internship_course: internshipCourse,
          mobile,
          email,
          linkedin_url: linkedinUrl,
          github_url: githubUrl,
          technical_skills: skills,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body.fieldErrors) setFieldErrors(body.fieldErrors);
        setError(body.error || "Unable to update student record.");
        return;
      }

      await onSaved();
      onClose();
    } catch {
      setError("Network error while updating student.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit Student Details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-white">Edit Student Details</h2>
            <p className="text-xs text-slate-400">
              Updates validate uniqueness while excluding this student&apos;s own record.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-300 hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5">
          {error ? (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Student Name
              </label>
              <input
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                className={inputClass(Boolean(fieldErrors.student_name))}
              />
              {fieldErrors.student_name ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.student_name}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                College Name
              </label>
              <input
                type="text"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                className={inputClass(Boolean(fieldErrors.college_name))}
              />
              {fieldErrors.college_name ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.college_name}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Branch
              </label>
              <input
                type="text"
                list="admin-branch-list"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className={inputClass(Boolean(fieldErrors.branch))}
              />
              <datalist id="admin-branch-list">
                {BRANCH_OPTIONS.filter((b) => b !== "Other").map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
              {fieldErrors.branch ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.branch}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Course for Internship
              </label>
              <select
                value={internshipCourse}
                onChange={(e) => setInternshipCourse(e.target.value)}
                className={inputClass(Boolean(fieldErrors.internship_course))}
              >
                <option value="">Select course for internship</option>
                {Array.from(
                  new Set([
                    ...INTERNSHIP_COURSE_OPTIONS,
                    ...(student.internship_course ? [student.internship_course] : []),
                  ])
                ).map((course) => (
                  <option key={course} value={course}>
                    {course}
                  </option>
                ))}
              </select>
              {fieldErrors.internship_course ? (
                <p className="mt-1 text-xs text-rose-400">
                  {fieldErrors.internship_course}
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Mobile Number
              </label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className={inputClass(Boolean(fieldErrors.mobile))}
              />
              {fieldErrors.mobile ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.mobile}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass(Boolean(fieldErrors.email))}
              />
              {fieldErrors.email ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.email}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Academic Year
              </label>
              <input
                type="text"
                list="admin-academic-year-list"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="e.g. 3rd Year"
                className={inputClass(Boolean(fieldErrors.academic_year))}
              />
              <datalist id="admin-academic-year-list">
                {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr} />
                ))}
              </datalist>
              {fieldErrors.academic_year ? (
                <p className="mt-1 text-xs text-rose-400">
                  {fieldErrors.academic_year}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                LinkedIn Profile URL
              </label>
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="Optional or valid linkedin.com URL"
                className={inputClass(Boolean(fieldErrors.linkedin_url))}
              />
              {fieldErrors.linkedin_url ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.linkedin_url}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                GitHub Profile URL
              </label>
              <input
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="Optional or valid github.com URL"
                className={inputClass(Boolean(fieldErrors.github_url))}
              />
              {fieldErrors.github_url ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.github_url}</p>
              ) : null}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-300">
              Technical Skills
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TECHNICAL_SKILL_OPTIONS.map((skill) => {
                const selected = skills.includes(skill);
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => toggleSkill(skill)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-amber-400 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-[#090a0f] text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {skill}
                  </button>
                );
              })}
            </div>
            {fieldErrors.technical_skills ? (
              <p className="mt-1 text-xs text-rose-400">
                {fieldErrors.technical_skills}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2.5 border-t border-white/10 pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/[0.08] disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
