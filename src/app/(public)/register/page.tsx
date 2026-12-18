import { PROGRAM_CONFIG } from "@/config/program";
import { RegistrationForm } from "@/components/public/RegistrationForm";
import { getPublicPaymentGatewayConfig } from "@/lib/payment-gateway";
import { getPublicRegistrationStatus } from "@/lib/registration-cycles";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const [initialGatewayConfig, initialRegistrationStatus] = await Promise.all([
    getPublicPaymentGatewayConfig(),
    getPublicRegistrationStatus(),
  ]);
  const cashfreeEnabled = initialGatewayConfig.cashfreeEnabled;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto mb-10 max-w-3xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
          Student Registration
        </p>
        <h1
          className="mt-2 bg-gradient-to-b from-white to-slate-300 bg-clip-text pb-[0.1em] text-2xl font-bold leading-[1.2] text-transparent sm:text-4xl"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Register for {PROGRAM_CONFIG.title}
        </h1>
        <p className="mt-3 text-sm text-slate-300 sm:text-base">
          {cashfreeEnabled
            ? "Fill in your student details, upload your resume, and complete payment via Cashfree Checkout."
            : "Fill in your student details, upload your resume, and complete payment via PhonePe UPI QR."}
        </p>
      </div>

      <RegistrationForm
        cashfreeEnabled={cashfreeEnabled}
        initialGatewayConfig={initialGatewayConfig}
        initialRegistrationStatus={initialRegistrationStatus}
      />
    </div>
  );
}
