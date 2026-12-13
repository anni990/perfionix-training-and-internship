import { Suspense } from "react";
import { PaymentResultClient } from "@/components/public/PaymentResultClient";

export default function PaymentPendingPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-24">
      <Suspense fallback={null}>
        <PaymentResultClient expectedView="pending" />
      </Suspense>
    </div>
  );
}
