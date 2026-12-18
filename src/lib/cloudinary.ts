import { v2 as cloudinary } from "cloudinary";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { ImageMimeType, ResumeMimeType } from "@/lib/validation";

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

function extractCloudinaryImageInfo(url: string): {
  publicId: string;
  type: "upload" | "authenticated" | "private";
  ext: string;
} | null {
  if (url.startsWith("cloudinary-auth://")) {
    const rest = url.slice("cloudinary-auth://".length);
    const match = rest.match(/^(.+)\.([a-zA-Z0-9]+)$/);
    if (!match?.[1] || !match[2]) return null;
    return {
      type: "authenticated",
      publicId: match[1],
      ext: match[2].toLowerCase(),
    };
  }

  if (url.startsWith("cloudinary-private://")) {
    const rest = url.slice("cloudinary-private://".length);
    const match = rest.match(/^(.+)\.([a-zA-Z0-9]+)$/);
    if (!match?.[1] || !match[2]) return null;
    return {
      type: "private",
      publicId: match[1],
      ext: match[2].toLowerCase(),
    };
  }

  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes("cloudinary.com")) return null;
    const match = parsed.pathname.match(
      /\/image\/(upload|authenticated|private)\/(?:s--[^/]+--\/)?(?:v\d+\/)?(.+)\.([a-zA-Z0-9]+)$/
    );
    if (!match?.[1] || !match[2] || !match[3]) return null;
    return {
      type: match[1] as "upload" | "authenticated" | "private",
      publicId: match[2],
      ext: match[3].toLowerCase(),
    };
  } catch {
    return null;
  }
}

async function storePrivateImage(
  buffer: Buffer,
  mimeType: ImageMimeType,
  cloudinaryFolder: string,
  localDirName: string,
  localRoutePrefix: string
): Promise<string> {
  const ext =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : "jpg";

  if (isCloudinaryConfigured()) {
    configureCloudinary();

    const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: cloudinaryFolder,
      resource_type: "image",
      type: "authenticated",
      public_id: `${Date.now()}-${crypto.randomUUID()}`,
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
    });
    // Store opaque authenticated reference rather than a pre-signed CDN URL
    return `cloudinary-auth://${result.public_id}.${ext}`;
  }

  // Private local fallback when Cloudinary keys are not configured (kept outside public/)
  if (process.env.VERCEL === "1") {
    throw new Error("Cloudinary credentials are required for file storage on Vercel.");
  }

  const filename = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const dir = path.join(process.cwd(), "storage", localDirName);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), buffer);

  return `${localRoutePrefix}${filename}`;
}

export async function storePaymentScreenshot(
  buffer: Buffer,
  mimeType: ImageMimeType
): Promise<string> {
  return storePrivateImage(
    buffer,
    mimeType,
    "perfionix/payment-screenshots",
    "screenshots",
    "/api/admin/screenshots/"
  );
}

export async function storeDoubtScreenshot(
  buffer: Buffer,
  mimeType: ImageMimeType
): Promise<string> {
  return storePrivateImage(
    buffer,
    mimeType,
    "perfionix/doubt-screenshots",
    "doubt-screenshots",
    "local-doubt://"
  );
}

export async function fetchPaymentScreenshotBuffer(
  screenshotUrl: string
): Promise<{ buffer: Buffer; ext: string; contentType: string } | null> {
  const mimeForExt = (ext: string): string => {
    const lower = ext.toLowerCase();
    if (lower === "png" || lower === ".png") return "image/png";
    if (lower === "webp" || lower === ".webp") return "image/webp";
    return "image/jpeg";
  };

  if (screenshotUrl.startsWith("/api/admin/screenshots/")) {
    const safeName = path.basename(screenshotUrl);
    const filePath = path.join(process.cwd(), "storage", "screenshots", safeName);
    const buffer = await fs.readFile(filePath);
    const ext = path.extname(safeName).toLowerCase() || ".jpg";
    return {
      buffer,
      ext: ext.startsWith(".") ? ext : `.${ext}`,
      contentType: mimeForExt(ext),
    };
  }

  if (screenshotUrl.startsWith("local-doubt://")) {
    const safeName = path.basename(screenshotUrl.slice("local-doubt://".length));
    const filePath = path.join(process.cwd(), "storage", "doubt-screenshots", safeName);
    const buffer = await fs.readFile(filePath);
    const ext = path.extname(safeName).toLowerCase() || ".jpg";
    return {
      buffer,
      ext: ext.startsWith(".") ? ext : `.${ext}`,
      contentType: mimeForExt(ext),
    };
  }

  if (isCloudinaryConfigured()) {
    const info = extractCloudinaryImageInfo(screenshotUrl);
    if (info) {
      if (info.type === "authenticated" || info.type === "private") {
        configureCloudinary();
        const signedUrl = cloudinary.utils.private_download_url(
          info.publicId,
          info.ext,
          {
            resource_type: "image",
            type: info.type,
            expires_at: Math.floor(Date.now() / 1000) + 300,
          }
        );
        const signedRes = await fetch(signedUrl);
        if (signedRes.ok) {
          return {
            buffer: Buffer.from(await signedRes.arrayBuffer()),
            ext: `.${info.ext}`,
            contentType: mimeForExt(info.ext),
          };
        }
      }
    }
  }

  const upstream = await fetch(screenshotUrl);
  if (!upstream.ok) {
    return null;
  }
  const contentType = upstream.headers.get("content-type") || "image/jpeg";
  const ext = contentType.includes("png")
    ? ".png"
    : contentType.includes("webp")
      ? ".webp"
      : ".jpg";
  return {
    buffer: Buffer.from(await upstream.arrayBuffer()),
    ext,
    contentType,
  };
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
      const info = extractCloudinaryImageInfo(screenshotUrl);
      if (info) {
        configureCloudinary();
        await cloudinary.uploader.destroy(info.publicId, {
          resource_type: "image",
          type: info.type,
        });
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

export function sanitizeDocumentFilename(
  originalName: string,
  ext: "pdf" | "doc" | "docx",
  fallbackBase = "document"
): string {
  const base = path
    .basename(originalName, path.extname(originalName))
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${base || fallbackBase}.${ext}`;
}

export async function storeAssignmentDocument(
  buffer: Buffer,
  meta: { mimeType: ResumeMimeType; ext: "pdf" | "doc" | "docx"; originalName: string }
): Promise<{ storageUrl: string; publicId: string | null; sanitizedFilename: string }> {
  const sanitizedFilename = sanitizeDocumentFilename(
    meta.originalName,
    meta.ext,
    "assignment-doc"
  );
  const storedKey = `${Date.now()}-${crypto.randomUUID()}.${meta.ext}`;

  if (isCloudinaryConfigured()) {
    configureCloudinary();
    const dataUri = `data:${meta.mimeType};base64,${buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: "perfionix/assignment-docs",
      resource_type: "raw",
      public_id: storedKey,
      use_filename: false,
    });
    return {
      storageUrl: result.secure_url,
      publicId: result.public_id,
      sanitizedFilename,
    };
  }

  if (process.env.VERCEL === "1") {
    throw new Error("Cloudinary credentials are required for file storage on Vercel.");
  }

  const dir = path.join(process.cwd(), "storage", "assignment-docs");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, storedKey), buffer);

  return {
    storageUrl: `local-assignment-doc://${storedKey}`,
    publicId: null,
    sanitizedFilename,
  };
}

export async function fetchAssignmentDocumentBuffer(
  storageUrl: string,
  publicId?: string | null
): Promise<Buffer | null> {
  if (storageUrl.startsWith("local-assignment-doc://")) {
    const safeName = path.basename(storageUrl.slice("local-assignment-doc://".length));
    const filePath = path.join(process.cwd(), "storage", "assignment-docs", safeName);
    return fs.readFile(filePath).catch(() => null);
  }

  if (isCloudinaryConfigured()) {
    const resolvedPublicId = publicId || extractCloudinaryRawPublicId(storageUrl);
    if (resolvedPublicId) {
      configureCloudinary();
      const signedUrl = cloudinary.utils.private_download_url(resolvedPublicId, "", {
        resource_type: "raw",
        type: "upload",
        expires_at: Math.floor(Date.now() / 1000) + 300,
      });
      const signedRes = await fetch(signedUrl, { cache: "no-store" });
      if (signedRes.ok) {
        return Buffer.from(await signedRes.arrayBuffer());
      }
    }
  }

  const upstream = await fetch(storageUrl, { cache: "no-store" });
  if (!upstream.ok) {
    return null;
  }
  return Buffer.from(await upstream.arrayBuffer());
}

export async function deleteAssignmentDocument(
  storageUrl: string | null | undefined,
  publicId?: string | null
): Promise<void> {
  if (!storageUrl) return;
  try {
    if (storageUrl.startsWith("local-assignment-doc://")) {
      const safeName = path.basename(storageUrl.slice("local-assignment-doc://".length));
      const filePath = path.join(process.cwd(), "storage", "assignment-docs", safeName);
      await fs.unlink(filePath).catch(() => {});
      return;
    }

    if (isCloudinaryConfigured()) {
      const resolvedPublicId = publicId || extractCloudinaryRawPublicId(storageUrl);
      if (resolvedPublicId) {
        configureCloudinary();
        await cloudinary.uploader.destroy(resolvedPublicId, { resource_type: "raw" });
      }
    }
  } catch (err) {
    console.warn("Best-effort assignment attachment cleanup failed:", err);
  }
}

export async function storeProfileImage(
  buffer: Buffer,
  mimeType: ImageMimeType,
  studentId: string
): Promise<{ url: string; publicId: string }> {
  const ext =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : "jpg";
  const uniqueKey = `${studentId}-${Date.now()}-${crypto.randomUUID()}`;

  if (isCloudinaryConfigured()) {
    configureCloudinary();
    const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: "perfionix/profile-images",
      resource_type: "image",
      type: "upload",
      public_id: uniqueKey,
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      overwrite: true,
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
    };
  }

  if (process.env.VERCEL === "1") {
    throw new Error("Cloudinary credentials are required for file storage on Vercel.");
  }

  const filename = `${uniqueKey}.${ext}`;
  const dir = path.join(process.cwd(), "storage", "profile-images");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), buffer);

  return {
    url: `/api/training/profile-image/${encodeURIComponent(studentId)}?file=${encodeURIComponent(filename)}`,
    publicId: `local:${filename}`,
  };
}

export async function readLocalProfileImageBuffer(
  filename: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename) return null;
  const filePath = path.join(process.cwd(), "storage", "profile-images", safeName);
  try {
    const buffer = await fs.readFile(filePath);
    const ext = path.extname(safeName).toLowerCase();
    const contentType =
      ext === ".png"
        ? "image/png"
        : ext === ".webp"
          ? "image/webp"
          : "image/jpeg";
    return { buffer, contentType };
  } catch {
    return null;
  }
}

export async function deleteProfileImage(
  publicId: string | null | undefined,
  imageUrl?: string | null
): Promise<void> {
  try {
    if (publicId?.startsWith("local:")) {
      const safeName = path.basename(publicId.slice("local:".length));
      if (safeName) {
        const filePath = path.join(process.cwd(), "storage", "profile-images", safeName);
        await fs.unlink(filePath).catch(() => {});
      }
      return;
    }

    if (isCloudinaryConfigured()) {
      const resolvedPublicId =
        publicId || (imageUrl ? extractCloudinaryImageInfo(imageUrl)?.publicId : null);
      if (resolvedPublicId) {
        configureCloudinary();
        await cloudinary.uploader.destroy(resolvedPublicId, {
          resource_type: "image",
          type: "upload",
        });
      }
    }
  } catch (err) {
    console.warn("Best-effort profile image cleanup failed:", err);
  }
}
