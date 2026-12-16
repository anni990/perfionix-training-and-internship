import { RegistrationManagementPanel } from "@/components/admin/RegistrationManagementPanel";

export const dynamic = "force-dynamic";

export default function AdminRegistrationPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Registration Management
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage First Come, First Serve seat limits, IST reopening schedules,
          manual open/close status, and registration batch cycles.
        </p>
      </div>

      <RegistrationManagementPanel />
    </div>
  );
}
