// US-039 crop math (`src/screenshot/crop.ts`): pure functions from a drag in CSS pixels of the host
// page and the capture's metadata to the pixel rectangle cut from the captured image. The pixel
// cut of a real image in both engines is `tests/contract/us-039-canvas-crop.spec.ts`.
import { describe, expect, test } from "vitest";
import { cropRect, frozenLayout, isBigEnough, selectionFrom, type CaptureGeometry } from "../../src/screenshot/crop";
import { MIN_SELECTION_PX } from "../../src/screenshot/limits";

const VIEW = { width: 1280, height: 800 };

/** A capture as `xcap` gives it: the whole window, a title bar of 28 CSS px above the page. */
function captureAt(scale: number, frame = { left: 0, top: 28 }): CaptureGeometry {
  const left = Math.round(frame.left * scale);
  const top = Math.round(frame.top * scale);
  const width = Math.round(VIEW.width * scale);
  const height = Math.round(VIEW.height * scale);
  return {
    scale,
    image: { width: width + left, height: height + top },
    outer: { x: 500, y: 300 },
    inner: { x: 500 + left, y: 300 + top, width, height },
  };
}

describe("US-039 crop math", () => {
  for (const scale of [1, 1.25, 1.5, 2]) {
    test(`US-039-AC3: at scale ${scale} the cropped pixel size is the selection size times the scale`, () => {
      const c = captureAt(scale);
      const r = cropRect({ x: 200, y: 120, width: 640, height: 260 }, c);
      expect([r.width, r.height]).toEqual([640 * scale, 260 * scale]);
      // Placed inside the page, below the window frame.
      expect([r.x, r.y]).toEqual([200 * scale, Math.round(28 * scale) + 120 * scale]);
    });

    test(`US-039-AC3: at scale ${scale} sizes that do not multiply to whole pixels round to the nearest pixel`, () => {
      const c = captureAt(scale);
      const r = cropRect({ x: 33, y: 17, width: 101, height: 37 }, c);
      expect([r.width, r.height]).toEqual([Math.round(101 * scale), Math.round(37 * scale)]);
      expect([r.x, r.y]).toEqual([Math.round(33 * scale), Math.round(28 * scale) + Math.round(17 * scale)]);
    });

    test(`US-039-AC3: at scale ${scale} a selection of the whole page is the whole page and never leaves the image`, () => {
      const c = captureAt(scale);
      const r = cropRect({ x: 0, y: 0, width: VIEW.width, height: VIEW.height }, c);
      expect(r).toEqual({ x: 0, y: c.image.height - c.inner.height, width: c.inner.width, height: c.inner.height });
      expect(r.x + r.width).toBeLessThanOrEqual(c.image.width);
      expect(r.y + r.height).toBeLessThanOrEqual(c.image.height);
    });
  }

  test("US-039-AC3: a capture of the page alone (no frame, Linux webview snapshot) is cut at the same place", () => {
    const c: CaptureGeometry = { scale: 1.5, image: { width: 1920, height: 1200 }, outer: { x: 10, y: 10 }, inner: { x: 10, y: 10, width: 1920, height: 1200 } };
    expect(cropRect({ x: 10, y: 20, width: 100, height: 50 }, c)).toEqual({ x: 15, y: 30, width: 150, height: 75 });
  });

  test("US-039-AC3: the frozen image is laid out so the page part sits exactly under the page", () => {
    const c = captureAt(2);
    expect(frozenLayout(c)).toEqual({ left: 0, top: -28, width: VIEW.width, height: VIEW.height + 28 });
  });

  test("US-039-AC2: a drag in any direction gives the same rectangle, kept inside the page", () => {
    const a = selectionFrom({ x: 100, y: 80 }, { x: 300, y: 200 }, VIEW);
    const b = selectionFrom({ x: 300, y: 200 }, { x: 100, y: 80 }, VIEW);
    expect(a).toEqual({ x: 100, y: 80, width: 200, height: 120 });
    expect(b).toEqual(a);
    expect(selectionFrom({ x: 1200, y: 700 }, { x: 5000, y: -50 }, VIEW)).toEqual({ x: 1200, y: 0, width: 80, height: 700 });
  });

  test("US-039-AC5: smaller than 10x10 px in either direction is too small; 10x10 is enough", () => {
    expect(MIN_SELECTION_PX).toBe(10);
    expect(isBigEnough({ x: 0, y: 0, width: 10, height: 10 })).toBe(true);
    expect(isBigEnough({ x: 0, y: 0, width: 9.9, height: 400 })).toBe(false);
    expect(isBigEnough({ x: 0, y: 0, width: 400, height: 9 })).toBe(false);
    expect(isBigEnough({ x: 0, y: 0, width: 0, height: 0 })).toBe(false);
  });
});
