import { v2 as cloudinary } from "cloudinary";
import { prisma } from "@/lib/prisma";

export type UsageSeverity = "normal" | "moderate" | "high" | "critical" | "unknown";

export interface MongoUsageMetrics {
  ok: boolean;
  error?: string;
  databaseName: string;
  collectionsCount: number;
  documentsCount: number;
  dataSizeBytes: number;
  dataSizeFormatted: string;
  storageSizeBytes: number;
  storageSizeFormatted: string;
  indexSizeBytes: number;
  indexSizeFormatted: string;
  usedBytes: number;
  usedFormatted: string;
  limitBytes: number | null;
  limitFormatted: string | null;
  limitSource: "env" | "unconfigured";
  remainingBytes: number | null;
  remainingFormatted: string | null;
  usedPercent: number | null;
  severity: UsageSeverity;
  fetchedAt: string;
}

export interface CloudinaryUsageMetrics {
  ok: boolean;
  error?: string;
  cloudName: string;
  planName: string;
  billingMode: "fixed_storage" | "credits";
  storageUsedBytes: number;
  storageUsedFormatted: string;
  storageCreditsUsed: number | null;
  storageLimitBytes: number | null;
  storageLimitFormatted: string | null;
  storageRemainingBytes: number | null;
  storageRemainingFormatted: string | null;
  creditsUsed: number | null;
  creditsLimit: number | null;
  creditsRemaining: number | null;
  usedPercent: number | null;
  severity: UsageSeverity;
  resourcesCount: number | null;
  objectsCount: number | null;
  bandwidthUsedFormatted: string | null;
  providerLastUpdated: string | null;
  fetchedAt: string;
}

export interface StorageUsageReport {
  mongodb: MongoUsageMetrics;
  cloudinary: CloudinaryUsageMetrics;
  cached: boolean;
  cacheTtlSeconds: number;
  updatedAt: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const globalForStorageCache = globalThis as unknown as {
  perfionixCloudinaryCache?: {
    metrics: CloudinaryUsageMetrics;
    expiresAt: number;
  };
};

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 MB";
  const gb = 1024 * 1024 * 1024;
  const mb = 1024 * 1024;
  if (bytes >= gb) {
    return `${(bytes / gb).toFixed(2)} GB`;
  }
  return `${(bytes / mb).toFixed(2)} MB`;
}

export function classifyUsageSeverity(percent: number | null): UsageSeverity {
  if (percent === null || !Number.isFinite(percent)) return "unknown";
  if (percent >= 90) return "critical";
  if (percent >= 80) return "high";
  if (percent >= 60) return "moderate";
  return "normal";
}

function parsePositiveEnvNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function getEnvMongoLimitBytes(): number | null {
  const bytesVal = parsePositiveEnvNumber(process.env.MONGODB_STORAGE_LIMIT_BYTES);
  if (bytesVal) return Math.round(bytesVal);

  const mbVal = parsePositiveEnvNumber(process.env.MONGODB_STORAGE_LIMIT_MB);
  if (mbVal) return Math.round(mbVal * 1024 * 1024);

  const gbVal = parsePositiveEnvNumber(process.env.MONGODB_STORAGE_LIMIT_GB);
  if (gbVal) return Math.round(gbVal * 1024 * 1024 * 1024);

  return null;
}

function getEnvCloudinaryLimitBytes(): number | null {
  const bytesVal = parsePositiveEnvNumber(process.env.CLOUDINARY_STORAGE_LIMIT_BYTES);
  if (bytesVal) return Math.round(bytesVal);

  const mbVal = parsePositiveEnvNumber(process.env.CLOUDINARY_STORAGE_LIMIT_MB);
  if (mbVal) return Math.round(mbVal * 1024 * 1024);

  const gbVal = parsePositiveEnvNumber(process.env.CLOUDINARY_STORAGE_LIMIT_GB);
  if (gbVal) return Math.round(gbVal * 1024 * 1024 * 1024);

  return null;
}

async function fetchMongoUsage(): Promise<MongoUsageMetrics> {
  const fetchedAt = new Date().toISOString();

  try {
    const stats = (await prisma.$runCommandRaw({ dbStats: 1 })) as {
      db?: string;
      collections?: number;
      objects?: number;
      dataSize?: number;
      storageSize?: number;
      indexSize?: number;
      totalSize?: number;
    };

    const databaseName = stats?.db || "perfionix_ai";
    const collectionsCount = Number(stats?.collections ?? 0);
    const documentsCount = Number(stats?.objects ?? 0);
    const dataSizeBytes = Number(stats?.dataSize ?? 0);
    const storageSizeBytes = Number(stats?.storageSize ?? 0);
    const indexSizeBytes = Number(stats?.indexSize ?? 0);
    const usedBytes = Number(
      stats?.totalSize ?? (storageSizeBytes + indexSizeBytes || dataSizeBytes)
    );

    const envLimitBytes = getEnvMongoLimitBytes();
    const limitBytes = envLimitBytes ?? null;
    const limitSource: MongoUsageMetrics["limitSource"] = envLimitBytes
      ? "env"
      : "unconfigured";

    const remainingBytes =
      limitBytes !== null ? Math.max(0, limitBytes - usedBytes) : null;
    const usedPercent =
      limitBytes !== null && limitBytes > 0
        ? Math.min(100, Math.round((usedBytes / limitBytes) * 10000) / 100)
        : null;

    return {
      ok: true,
      databaseName,
      collectionsCount,
      documentsCount,
      dataSizeBytes,
      dataSizeFormatted: formatStorageBytes(dataSizeBytes),
      storageSizeBytes,
      storageSizeFormatted: formatStorageBytes(storageSizeBytes),
      indexSizeBytes,
      indexSizeFormatted: formatStorageBytes(indexSizeBytes),
      usedBytes,
      usedFormatted: formatStorageBytes(usedBytes),
      limitBytes,
      limitFormatted: limitBytes !== null ? formatStorageBytes(limitBytes) : null,
      limitSource,
      remainingBytes,
      remainingFormatted:
        remainingBytes !== null ? formatStorageBytes(remainingBytes) : null,
      usedPercent,
      severity: classifyUsageSeverity(usedPercent),
      fetchedAt,
    };
  } catch (err) {
    console.error("MongoDB usage check failed:", err);
    return {
      ok: false,
      error: "Unable to query MongoDB database statistics.",
      databaseName: "perfionix_ai",
      collectionsCount: 0,
      documentsCount: 0,
      dataSizeBytes: 0,
      dataSizeFormatted: "0 MB",
      storageSizeBytes: 0,
      storageSizeFormatted: "0 MB",
      indexSizeBytes: 0,
      indexSizeFormatted: "0 MB",
      usedBytes: 0,
      usedFormatted: "0 MB",
      limitBytes: null,
      limitFormatted: null,
      limitSource: "unconfigured",
      remainingBytes: null,
      remainingFormatted: null,
      usedPercent: null,
      severity: "unknown",
      fetchedAt,
    };
  }
}

async function fetchCloudinaryUsage(): Promise<CloudinaryUsageMetrics> {
  const fetchedAt = new Date().toISOString();
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || "";

  if (
    !cloudName ||
    !apiKey ||
    !apiSecret ||
    cloudName === "your-cloud-name" ||
    apiKey === "your-api-key" ||
    apiSecret === "your-api-secret"
  ) {
    return {
      ok: false,
      error: "Cloudinary credentials are not configured.",
      cloudName: cloudName || "Unconfigured",
      planName: "Unknown",
      billingMode: "credits",
      storageUsedBytes: 0,
      storageUsedFormatted: "0 MB",
      storageCreditsUsed: null,
      storageLimitBytes: null,
      storageLimitFormatted: null,
      storageRemainingBytes: null,
      storageRemainingFormatted: null,
      creditsUsed: null,
      creditsLimit: null,
      creditsRemaining: null,
      usedPercent: null,
      severity: "unknown",
      resourcesCount: null,
      objectsCount: null,
      bandwidthUsedFormatted: null,
      providerLastUpdated: null,
      fetchedAt,
    };
  }

  try {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    const usage = await cloudinary.api.usage();
    const planName = typeof usage?.plan === "string" ? usage.plan : "Standard";
    const storageUsedBytes = Number(usage?.storage?.usage ?? 0);
    const storageCreditsUsed =
      typeof usage?.storage?.credits_usage === "number"
        ? usage.storage.credits_usage
        : null;

    const apiStorageLimitBytes =
      typeof usage?.storage?.limit === "number" && usage.storage.limit > 0
        ? usage.storage.limit
        : null;
    const envStorageLimitBytes = getEnvCloudinaryLimitBytes();
    const effectiveStorageLimitBytes = apiStorageLimitBytes ?? envStorageLimitBytes;

    const creditsUsed =
      typeof usage?.credits?.usage === "number" ? usage.credits.usage : null;
    const creditsLimit =
      typeof usage?.credits?.limit === "number" && usage.credits.limit > 0
        ? usage.credits.limit
        : null;
    const creditsUsedPercent =
      typeof usage?.credits?.used_percent === "number"
        ? Math.min(100, Math.round(usage.credits.used_percent * 100) / 100)
        : creditsUsed !== null && creditsLimit !== null
          ? Math.min(100, Math.round((creditsUsed / creditsLimit) * 10000) / 100)
          : null;
    const creditsRemaining =
      creditsUsed !== null && creditsLimit !== null
        ? Math.max(0, Math.round((creditsLimit - creditsUsed) * 100) / 100)
        : null;

    const isFixedStorageMode = effectiveStorageLimitBytes !== null;
    const storageRemainingBytes =
      effectiveStorageLimitBytes !== null
        ? Math.max(0, effectiveStorageLimitBytes - storageUsedBytes)
        : null;
    const storageUsedPercent =
      effectiveStorageLimitBytes !== null && effectiveStorageLimitBytes > 0
        ? Math.min(
            100,
            Math.round((storageUsedBytes / effectiveStorageLimitBytes) * 10000) /
              100
          )
        : null;

    const primaryPercent = isFixedStorageMode
      ? storageUsedPercent
      : creditsUsedPercent;

    return {
      ok: true,
      cloudName,
      planName,
      billingMode: isFixedStorageMode ? "fixed_storage" : "credits",
      storageUsedBytes,
      storageUsedFormatted: formatStorageBytes(storageUsedBytes),
      storageCreditsUsed,
      storageLimitBytes: effectiveStorageLimitBytes,
      storageLimitFormatted:
        effectiveStorageLimitBytes !== null
          ? formatStorageBytes(effectiveStorageLimitBytes)
          : null,
      storageRemainingBytes,
      storageRemainingFormatted:
        storageRemainingBytes !== null
          ? formatStorageBytes(storageRemainingBytes)
          : null,
      creditsUsed,
      creditsLimit,
      creditsRemaining,
      usedPercent: primaryPercent,
      severity: classifyUsageSeverity(primaryPercent),
      resourcesCount:
        typeof usage?.resources === "number" ? usage.resources : null,
      objectsCount:
        typeof usage?.objects?.usage === "number" ? usage.objects.usage : null,
      bandwidthUsedFormatted:
        typeof usage?.bandwidth?.usage === "number"
          ? formatStorageBytes(usage.bandwidth.usage)
          : null,
      providerLastUpdated:
        typeof usage?.last_updated === "string" ? usage.last_updated : null,
      fetchedAt,
    };
  } catch (err) {
    console.error("Cloudinary usage API failed:", err);
    return {
      ok: false,
      error: "Unable to reach Cloudinary Usage API right now.",
      cloudName,
      planName: "Unknown",
      billingMode: "credits",
      storageUsedBytes: 0,
      storageUsedFormatted: "0 MB",
      storageCreditsUsed: null,
      storageLimitBytes: null,
      storageLimitFormatted: null,
      storageRemainingBytes: null,
      storageRemainingFormatted: null,
      creditsUsed: null,
      creditsLimit: null,
      creditsRemaining: null,
      usedPercent: null,
      severity: "unknown",
      resourcesCount: null,
      objectsCount: null,
      bandwidthUsedFormatted: null,
      providerLastUpdated: null,
      fetchedAt,
    };
  }
}

async function getCloudinaryUsageCached(
  forceRefresh = false
): Promise<{ metrics: CloudinaryUsageMetrics; fromCache: boolean }> {
  const nowMs = Date.now();
  const cached = globalForStorageCache.perfionixCloudinaryCache;
  if (!forceRefresh && cached && cached.expiresAt > nowMs) {
    return { metrics: cached.metrics, fromCache: true };
  }

  const metrics = await fetchCloudinaryUsage();
  if (metrics.ok) {
    globalForStorageCache.perfionixCloudinaryCache = {
      metrics,
      expiresAt: nowMs + CACHE_TTL_MS,
    };
  }
  return { metrics, fromCache: false };
}

export async function getStorageUsageReport(
  forceRefresh = false
): Promise<StorageUsageReport> {
  // MongoDB dbStats always runs live; Cloudinary API uses 5-minute TTL cache
  const [mongodb, cloudinaryResult] = await Promise.all([
    fetchMongoUsage(),
    getCloudinaryUsageCached(forceRefresh),
  ]);

  return {
    mongodb,
    cloudinary: cloudinaryResult.metrics,
    cached: cloudinaryResult.fromCache,
    cacheTtlSeconds: Math.round(CACHE_TTL_MS / 1000),
    updatedAt: new Date().toISOString(),
  };
}
