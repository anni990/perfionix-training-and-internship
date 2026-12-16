import { TrainingManagementPanel } from "@/components/admin/TrainingManagementPanel";

export const dynamic = "force-dynamic";

export default function AdminTrainingPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Student Training Management
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Publish batch-scoped assignments, grade GitHub submissions, resolve mentor
          doubts, and schedule live IST training sessions.
        </p>
      </div>

      <TrainingManagementPanel />
    </div>
  );
}
