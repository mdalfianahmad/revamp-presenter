/**
 * The screenshot's image work in the page: show the captured PNG frozen under the overlay, and cut
 * the selected pixels out of it as a new PNG (US-039-AC3, AC4). Uses `createImageBitmap`, a canvas
 * and `toBlob`/`toDataURL` (contract: `tests/contract/us-039-canvas-crop.spec.ts`).
 */
import type { PixelRect } from "./crop";

const PNG = "image/png";

/** An object URL for the captured PNG; give it back with `releaseUrl`. */
export async function frozenUrl(png: Uint8Array): Promise<string> {
  return URL.createObjectURL(new Blob([png as BlobPart], { type: PNG }));
}

export function releaseUrl(url: string): void {
  URL.revokeObjectURL(url);
}

export interface CroppedPng {
  /** `data:image/png;base64,...`, the form presenting state carries (Content kind `image`). */
  dataUrl: string;
  /** The same PNG as bytes, for the clipboard. */
  bytes: Uint8Array;
  width: number;
  height: number;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("SHOT-CAPTURE: the crop could not be encoded"))), PNG));
}

/** Cut `rect` (pixels of the captured image) out of the PNG, pixel for pixel, no scaling. */
export async function cropPng(png: Uint8Array, rect: PixelRect): Promise<CroppedPng> {
  const bitmap = await createImageBitmap(new Blob([png as BlobPart], { type: PNG }));
  try {
    const canvas = document.createElement("canvas");
    canvas.width = rect.width;
    canvas.height = rect.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("SHOT-CAPTURE: no 2d canvas");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    const blob = await toBlob(canvas);
    return { dataUrl: canvas.toDataURL(PNG), bytes: new Uint8Array(await blob.arrayBuffer()), width: rect.width, height: rect.height };
  } finally {
    bitmap.close();
  }
}
