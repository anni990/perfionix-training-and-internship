import { PROGRAM_CONFIG } from "@/config/program";
import { RegistrationForm } from "@/components/public/RegistrationForm";

export default function RegisterPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto mb-10 max-w-2xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
          Student Registration
        </p>
        <h1
          className="mt-2 bg-gradient-to-b from-white to-slate-300 bg-clip-text text-3xl font-bold text-transparent sm:text-4xl"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Register for {PROGRAM_CONFIG.title}
        </h1>
        <p className="mt-3 text-sm text-slate-300 sm:text-base">
          Fill in your student details, upload your resume, and complete your registration securely via Cashfree Checkout.
        </p>
      </div>

      <RegistrationForm />
    </div>
  );
}
