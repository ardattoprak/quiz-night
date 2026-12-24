"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useSay } from "@/lib/lang";
import { translate } from "@/core/i18n";

const VIEW = 240;
const OUT = 256;

/** Loads a picked file as an image element. */
export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(translate("This file could not be opened as a picture.")));
    img.src = URL.createObjectURL(file);
  });
}

/** Shrinks a sticker so its longer side is at most `max` px, keeping PNG transparency. */
export async function resizeImage(file: File, max = 400): Promise<Blob> {
  const img = await loadImage(file);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * k);
  canvas.height = Math.round(img.naturalHeight * k);
  const ctx = canvas.getContext("2d")!;
  const png = file.type === "image/png" || file.type === "image/webp" || file.type === "image/gif";
  if (!png) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), png ? "image/png" : "image/jpeg", 0.9));
}

/**
 * Square crop for an avatar: drag to move, slider to zoom. The circle shows
 * what players will see; the saved image is `outSize`×`outSize` (256 by default).
 */
export function ImageCropper({
  file,
  onCancel,
  onDone,
  outSize = OUT,
  quality = 0.9,
}: {
  file: File;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
  outSize?: number;
  quality?: number;
}) {
  const say = useSay();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadImage(file)
      .then((i) => {
        if (cancelled) return;
        const s = VIEW / Math.min(i.naturalWidth, i.naturalHeight);
        setImg(i);
        setOffset({ x: (VIEW - i.naturalWidth * s) / 2, y: (VIEW - i.naturalHeight * s) / 2 });
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [file]);

  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-bad">{error}</p>
        <Button type="button" variant="ghost" onClick={onCancel}>{say("Close")}</Button>
      </div>
    );
  }
  if (!img) return <p>{say("Loading…")}</p>;

  const scale = (VIEW / Math.min(img.naturalWidth, img.naturalHeight)) * zoom;
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  const clamp = (x: number, y: number) => ({
    x: Math.min(0, Math.max(VIEW - w, x)),
    y: Math.min(0, Math.max(VIEW - h, y)),
  });
  const pos = clamp(offset.x, offset.y);

  const setZoomKeepingCentre = (z: number) => {
    const nextScale = (VIEW / Math.min(img.naturalWidth, img.naturalHeight)) * z;
    const cx = (VIEW / 2 - pos.x) / scale;
    const cy = (VIEW / 2 - pos.y) / scale;
    setZoom(z);
    setOffset({ x: VIEW / 2 - cx * nextScale, y: VIEW / 2 - cy * nextScale });
  };

  const save = () => {
    const canvas = document.createElement("canvas");
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext("2d")!;
    const k = outSize / VIEW;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, outSize, outSize);
    ctx.drawImage(img, pos.x * k, pos.y * k, w * k, h * k);
    canvas.toBlob((b) => b && onDone(b), "image/jpeg", quality);
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        className="relative cursor-grab touch-none overflow-hidden rounded-2xl bg-white select-none active:cursor-grabbing"
        style={{ width: VIEW, height: VIEW }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, ox: pos.x, oy: pos.y };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setOffset(clamp(d.ox + e.clientX - d.x, d.oy + e.clientY - d.y));
        }}
        onPointerUp={() => (drag.current = null)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img.src} alt="" draggable={false} className="absolute max-w-none" style={{ left: pos.x, top: pos.y, width: w, height: h }} />
        {/* Dim everything outside the circle players will see. */}
        <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_200px_rgb(0_0_0/0.45)]" />
      </div>
      <label className="flex w-full items-center gap-3 text-sm">
        {say("Zoom")}
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoomKeepingCentre(Number(e.target.value))} className="flex-1 accent-frame" />
      </label>
      <p className="text-xs text-cream/60">{say("Drag the picture to place it.")}</p>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>{say("Cancel")}</Button>
        <Button type="button" onClick={save}>{say("Crop and use")}</Button>
      </div>
    </div>
  );
}
