import { v2 as cloudinary } from "cloudinary";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { ResumeMimeType } from "@/lib/validation";

function isCloudinaryConfigured(): boolean {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  return Boolean(
    cloudName &&
      apiKey &&
      apiSecret &&
      cloudName !== "your-cloud-name" &&
      apiKey !== "your-api-key" &&
      apiSecret !== "your-api-secret"
  );
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

function extractCloudinaryPublicId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes("cloudinary.com")) return null;
    const match = parsed.pathname.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-zA-Z0-9]+$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export async function storePaymentScreenshot(
  buffer: Buffer,
  mimeType: "image/jpeg" | "image/png"
): Promise<string> {
  if (isCloudinaryConfigured()) {
    configureCloudinary();

    const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: "perfionix/payment-screenshots",
      resource_type: "image",
      allowed_formats: ["jpg", "jpeg", "png"],
    });
    return result.secure_url;
  }

  // Private local fallback when Cloudinary keys are not configured (kept outside public/)
  if (process.env.VERCEL === "1") {
    throw new Error("Cloudinary credentials are required for file storage on Vercel.");
  }

  const ext = mimeType === "image/png" ? "png" : "jpg";
  const filename = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const dir = path.join(process.cwd(), "storage", "screenshots");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), buffer);

  return `/api/admin/screenshots/${filename}`;
}

export async function deletePaymentScreenshot(
  screenshotUrl: string | null | undefined
): Promise<void> {
  if (!screenshotUrl) return;
  try {
    if (screenshotUrl.startsWith("/api/admin/screenshots/")) {
      const safeName = path.basename(screenshotUrl);
      const filePath = path.join(process.cwd(), "storage", "screenshots", safeName);
      await fs.unlink(filePath).catch(() => {});
      return;
    }

    if (isCloudinaryConfigured()) {
      const publicId = extractCloudinaryPublicId(screenshotUrl);
      if (publicId) {
        configureCloudinary();
        await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
      }
    }
  } catch (err) {
    console.warn("Best-effort screenshot cleanup failed:", err);
  }
}

function extractCloudinaryRawPublicId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes("cloudinary.com")) return null;
    const match = parsed.pathname.match(/\/raw\/upload\/(?:v\d+\/)?(.+)$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function sanitizeResumeFilename(
  originalName: string,
  ext: "pdf" | "doc" | "docx"
): string {
  const base = path
    .basename(originalName, path.extname(originalName))
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${base || "resume"}.${ext}`;
}

export async function storeResume(
  buffer: Buffer,
  meta: { mimeType: ResumeMimeType; ext: "pdf" | "doc" | "docx"; originalName: string }
): Promise<{ url: string; filename: string }> {
  const safeOriginal = sanitizeResumeFilename(meta.originalName, meta.ext);
  const storedKey = `${Date.now()}-${crypto.randomUUID()}.${meta.ext}`;

  if (isCloudinaryConfigured()) {
    configureCloudinary();
    const dataUri = `data:${meta.mimeType};base64,${buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: "perfionix/resumes",
      resource_type: "raw",
      public_id: storedKey,
      use_filename: false,
    });
    return { url: result.secure_url, filename: safeOriginal };
  }

  if (process.env.VERCEL === "1") {
    throw new Error("Cloudinary credentials are required for file storage on Vercel.");
  }

  const dir = path.join(process.cwd(), "storage", "resumes");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, storedKey), buffer);

  return {
    url: `/api/admin/resumes/${storedKey}`,
    filename: safeOriginal,
  };
}

export async function fetchResumeBuffer(
  resumeUrl: string
): Promise<Buffer | null> {
  if (resumeUrl.startsWith("/api/admin/resumes/")) {
    const safeFile = path.basename(resumeUrl);
    const filePath = path.join(process.cwd(), "storage", "resumes", safeFile);
    return fs.readFile(filePath);
  }

  if (isCloudinaryConfigured()) {
    const publicId = extractCloudinaryRawPublicId(resumeUrl);
    if (publicId) {
      configureCloudinary();
      const signedUrl = cloudinary.utils.private_download_url(publicId, "", {
        resource_type: "raw",
        type: "upload",
        expires_at: Math.floor(Date.now() / 1000) + 300,
      });
      const signedRes = await fetch(signedUrl);
      if (signedRes.ok) {
        return Buffer.from(await signedRes.arrayBuffer());
      }
    }
  }

  const upstream = await fetch(resumeUrl);
  if (!upstream.ok) {
    return null;
  }
  return Buffer.from(await upstream.arrayBuffer());
}

export async function deleteResume(resumeUrl: string | null | undefined): Promise<void> {
  if (!resumeUrl) return;
  try {
    if (resumeUrl.startsWith("/api/admin/resumes/")) {
      const safeName = path.basename(resumeUrl);
      const filePath = path.join(process.cwd(), "storage", "resumes", safeName);
      await fs.unlink(filePath).catch(() => {});
      return;
    }

    if (isCloudinaryConfigured()) {
      const publicId = extractCloudinaryRawPublicId(resumeUrl);
      if (publicId) {
        configureCloudinary();
        await cloudinary.uploader.destroy(publicId, { resource_type: "raw" });
      }
    }
  } catch (err) {
    console.warn("Best-effort resume cleanup failed:", err);
  }
}
