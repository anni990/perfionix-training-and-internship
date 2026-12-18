"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, RotateCcw, UploadCloud, X, ZoomIn, ZoomOut } from "lucide-react";

interface ProfileImageCropModalProps {
  file: File | null;
  uploading: boolean;
  uploadProgress: number;
  error: string | null;
  onCancel: () => void;
  onConfirmCrop: (croppedFile: File) => Promise<void> | void;
}

const CROP_VIEWPORT_SIZE = 260;
const EXPORT_DIMENSION = 512;

export function ProfileImageCropModal({
  file,
  uploading,
  uploadProgress,
  error,
  onCancel,
  onConfirmCrop,
}: ProfileImageCropModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: 1,
    h: 1,
  });
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null
  );
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!file) {
      setImageUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setZoom(1);
    setPanX(0);
    setPanY(0);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!file || !imageUrl) return null;

  const baseScale = Math.max(
    CROP_VIEWPORT_SIZE / Math.max(1, naturalSize.w),
    CROP_VIEWPORT_SIZE / Math.max(1, naturalSize.h)
  );
  const effectiveScale = baseScale * zoom;
  const renderedWidth = naturalSize.w * effectiveScale;
  const renderedHeight = naturalSize.h * effectiveScale;
  const maxPanX = Math.max(0, (renderedWidth - CROP_VIEWPORT_SIZE) / 2);
  const maxPanY = Math.max(0, (renderedHeight - CROP_VIEWPORT_SIZE) / 2);

  const clampPan = (nextX: number, nextY: number) => ({
    x: Math.min(maxPanX, Math.max(-maxPanX, nextX)),
    y: Math.min(maxPanY, Math.max(-maxPanY, nextY)),
  });

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.min(3, Math.max(1, nextZoom));
    setZoom(clampedZoom);
    const nextEffScale = baseScale * clampedZoom;
    const nextMaxX = Math.max(0, (naturalSize.w * nextEffScale - CROP_VIEWPORT_SIZE) / 2);
    const nextMaxY = Math.max(0, (naturalSize.h * nextEffScale - CROP_VIEWPORT_SIZE) / 2);
    setPanX((px) => Math.min(nextMaxX, Math.max(-nextMaxX, px)));
    setPanY((py) => Math.min(nextMaxY, Math.max(-nextMaxY, py)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (uploading) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX,
      panY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current || uploading) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const clamped = clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy);
    setPanX(clamped.x);
    setPanY(clamped.y);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture already released
      }
      setDragging(false);
      dragStartRef.current = null;
    }
  };

  const handleConfirm = async () => {
    if (uploading || !imgRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = EXPORT_DIMENSION;
    canvas.height = EXPORT_DIMENSION;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const ratio = EXPORT_DIMENSION / CROP_VIEWPORT_SIZE;
    const drawW = renderedWidth * ratio;
    const drawH = renderedHeight * ratio;
    const drawX = (EXPORT_DIMENSION - drawW) / 2 + panX * ratio;
    const drawY = (EXPORT_DIMENSION - drawH) / 2 + panY * ratio;

    ctx.fillStyle = "#090a0f";
    ctx.fillRect(0, 0, EXPORT_DIMENSION, EXPORT_DIMENSION);
    ctx.drawImage(imgRef.current, drawX, drawY, drawW, drawH);

    const targetMime =
      file.type === "image/png"
        ? "image/png"
        : file.type === "image/webp"
          ? "image/webp"
          : "image/jpeg";
    const ext =
      targetMime === "image/png"
        ? "png"
        : targetMime === "image/webp"
          ? "webp"
          : "jpg";

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, 0.92)
    );
    if (!blob) return;

    const croppedFile = new File([blob], `profile-avatar.${ext}`, {
      type: targetMime,
    });
    await onConfirmCrop(croppedFile);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Preview and Crop Profile Photo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0e1118] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white">
              Crop &amp; Preview Profile Photo
            </h3>
            <p className="text-[11px] text-slate-400">
              Drag to center your face inside the circular frame.
            </p>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onCancel}
            aria-label="Close photo cropper"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Circular Interactive Viewport */}
        <div className="flex flex-col items-center gap-3">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: CROP_VIEWPORT_SIZE, height: CROP_VIEWPORT_SIZE }}
            className="relative cursor-grab overflow-hidden rounded-full border-2 border-amber-400/70 bg-[#090a0f] shadow-[0_0_30px_rgba(251,191,36,0.18)] active:cursor-grabbing touch-none select-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={imageUrl}
              alt="Crop preview"
              onLoad={(e) => {
                const target = e.currentTarget;
                setNaturalSize({
                  w: target.naturalWidth || 1,
                  h: target.naturalHeight || 1,
                });
              }}
              draggable={false}
              style={{
                width: `${renderedWidth}px`,
                height: `${renderedHeight}px`,
                transform: `translate(calc(-50% + ${panX}px), calc(-50% + ${panY}px))`,
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
            />
          </div>

          {/* Zoom Controls */}
          <div className="flex w-full max-w-xs items-center gap-2.5">
            <button
              type="button"
              disabled={uploading || zoom <= 1}
              onClick={() => handleZoomChange(zoom - 0.15)}
              aria-label="Zoom out"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-1.5 text-slate-200 hover:bg-white/[0.08] disabled:opacity-40"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              disabled={uploading}
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              aria-label="Zoom level"
              className="flex-1 accent-amber-400"
            />
            <button
              type="button"
              disabled={uploading || zoom >= 3}
              onClick={() => handleZoomChange(zoom + 0.15)}
              aria-label="Zoom in"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-1.5 text-slate-200 hover:bg-white/[0.08] disabled:opacity-40"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setZoom(1);
                setPanX(0);
                setPanY(0);
              }}
              title="Reset crop"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/[0.08] disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {uploading ? (
          <div className="space-y-1.5 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3">
            <div className="flex items-center justify-between text-xs text-amber-200">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <UploadCloud className="h-3.5 w-3.5" />
                <span>Uploading profile photo...</span>
              </span>
              <span className="font-mono font-semibold">{uploadProgress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                style={{ width: `${uploadProgress}%` }}
                className="h-full rounded-full bg-amber-400 transition-all duration-150"
              />
            </div>
          </div>
        ) : null}

        {error ? (
          <p className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={uploading}
            onClick={onCancel}
            className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{uploading ? "Saving..." : "Save Photo"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
