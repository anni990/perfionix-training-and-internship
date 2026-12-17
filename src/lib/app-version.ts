import fs from "node:fs";
import path from "node:path";

let cachedServerAppVersion: string | null = null;

/**
 * Returns the build-specific deployment version on the server.
 * During `next build`, `next.config.ts` writes the generated version into `.next/BUILD_ID`
 * and injects the identical `NEXT_PUBLIC_APP_VERSION` into client bundles so client/server
 * version checks work reliably across local builds and Render production deployments.
 */
export function getServerAppVersion(): string {
  if (cachedServerAppVersion) {
    return cachedServerAppVersion;
  }

  try {
    const buildIdPath = path.join(process.cwd(), ".next", "BUILD_ID");
    if (fs.existsSync(buildIdPath)) {
      const fromFile = fs.readFileSync(buildIdPath, "utf8").trim();
      if (fromFile) {
        cachedServerAppVersion = fromFile;
        return fromFile;
      }
    }
  } catch {
    // Fall back cleanly in dev or non-filesystem runtimes
  }

  const fallback =
    process.env.NEXT_PUBLIC_APP_VERSION?.trim() ||
    process.env.RENDER_GIT_COMMIT?.trim().slice(0, 12) ||
    "dev";

  cachedServerAppVersion = fallback;
  return fallback;
}

export const NO_STORE_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
  "Surrogate-Control": "no-store",
} as const;
