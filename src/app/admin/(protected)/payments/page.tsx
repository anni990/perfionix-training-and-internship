import { PaymentsTable } from "@/components/admin/PaymentsTable";

export default function AdminPaymentsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Payments &amp; Transactions</h1>
        <p className="text-sm text-slate-400">
          Track Cashfree orders, transaction IDs, collected revenue, pending and failed attempts.
        </p>
      </div>
      <PaymentsTable />
    </div>
  );
}
