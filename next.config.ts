import crypto from "node:crypto";
import type { NextConfig } from "next";

const BUILD_VERSION =
  process.env.RENDER_GIT_COMMIT?.trim().slice(0, 12) ||
  process.env.VERCEL_GIT_COMMIT_SHA?.trim().slice(0, 12) ||
  process.env.NEXT_PUBLIC_APP_VERSION?.trim() ||
  `pfx-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;

const nextConfig: NextConfig = {
  generateBuildId: async () => BUILD_VERSION,
  experimental: {
    // Allow admin document uploads up to configurable 50 MB + multipart overhead through proxy
    proxyClientMaxBodySize: "55mb",
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: BUILD_VERSION,
  },
  serverExternalPackages: ["@prisma/client", "bcryptjs", "ws"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async headers() {
    const noStoreHeaders = [
      {
        key: "Cache-Control",
        value: "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      },
      { key: "Pragma", value: "no-cache" },
      { key: "Expires", value: "0" },
      { key: "Surrogate-Control", value: "no-store" },
    ];
    return [
      { source: "/api/settings/:path*", headers: noStoreHeaders },
      { source: "/api/version", headers: noStoreHeaders },
      { source: "/api/registration-status", headers: noStoreHeaders },
      { source: "/register", headers: noStoreHeaders },
      { source: "/api/admin/training/:path*", headers: noStoreHeaders },
      { source: "/api/training/attachments/:path*", headers: noStoreHeaders },
      { source: "/api/student/dashboard", headers: noStoreHeaders },
      { source: "/api/student/me", headers: noStoreHeaders },
      { source: "/api/student/notifications", headers: noStoreHeaders },
      { source: "/admin/training", headers: noStoreHeaders },
      { source: "/student/dashboard", headers: noStoreHeaders },
    ];
  },
};

export default nextConfig;
