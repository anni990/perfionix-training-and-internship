import { StorageUsageOverview } from "@/components/admin/StorageUsageOverview";

export const dynamic = "force-dynamic";

export default function AdminStoragePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Storage Usage Overview
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Monitor live Neon PostgreSQL database storage and Cloudinary cloud
          storage capacity across your Perfionix AI infrastructure.
        </p>
      </div>

      <StorageUsageOverview />
    </div>
  );
}
