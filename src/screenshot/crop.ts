/**
 * Screenshot crop math (US-039-AC2, AC3, AC5). Pure: a drag in CSS pixels of the host page and the
 * capture's geometry in, the pixel rectangle of the captured image out. The capture may be the
 * whole window (frame included, `xcap`) or the page alone (a webview snapshot); `inner - outer`
 * says where the page starts inside the image either way.
 */
import type { WindowCapture } from "../platform/bridge";
import { MIN_SELECTION_PX } from "./limits";

export interface Point {
  x: number;
  y: number;
}

/** A rectangle in CSS pixels of the host page. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A rectangle in whole pixels of the captured image. */
export type PixelRect = Rect;

export type CaptureGeometry = Omit<WindowCapture, "png">;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The rectangle between the drag's start and end, in any direction, kept inside the page. */
export function selectionFrom(start: Point, end: Point, view: { width: number; height: number }): Rect {
  const x1 = clamp(start.x, 0, view.width);
  const y1 = clamp(start.y, 0, view.height);
  const x2 = clamp(end.x, 0, view.width);
  const y2 = clamp(end.y, 0, view.height);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

/** A selection smaller than the minimum in either direction is ignored (US-039-AC5). */
export function isBigEnough(r: Rect): boolean {
  return r.width >= MIN_SELECTION_PX && r.height >= MIN_SELECTION_PX;
}

/** Where the page starts inside the captured image, in image pixels. */
function pageOffset(c: CaptureGeometry): Point {
  return { x: c.inner.x - c.outer.x, y: c.inner.y - c.outer.y };
}

/**
 * The pixels to cut: the selection's size times the scale factor, rounded to whole pixels
 * (US-039-AC3), at the selection's place in the page part of the image, never outside the page.
 */
export function cropRect(sel: Rect, c: CaptureGeometry): PixelRect {
  const off = pageOffset(c);
  const right = Math.min(off.x + c.inner.width, c.image.width);
  const bottom = Math.min(off.y + c.inner.height, c.image.height);
  const x = clamp(off.x + Math.round(sel.x * c.scale), off.x, right);
  const y = clamp(off.y + Math.round(sel.y * c.scale), off.y, bottom);
  const width = Math.min(Math.round(sel.width * c.scale), right - x);
  const height = Math.min(Math.round(sel.height * c.scale), bottom - y);
  return { x, y, width, height };
}

/** How to lay out the frozen image (CSS pixels) so its page part sits exactly under the page. */
export function frozenLayout(c: CaptureGeometry): { left: number; top: number; width: number; height: number } {
  const off = pageOffset(c);
  // `0 - v`, not `-v`: no negative zero.
  return { left: (0 - off.x) / c.scale, top: (0 - off.y) / c.scale, width: c.image.width / c.scale, height: c.image.height / c.scale };
}
