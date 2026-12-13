/**
 * Where the stage goes on the tablet's screen (US-052-AC2, AC5). The picture is laid out at the
 * stage size, then scaled as one piece: no font size, line break or page break is changed to fit.
 */
import { AUDIENCE_REFERENCE } from "../presenting/limits";

export interface Size {
  width: number;
  height: number;
}

const isSize = (v: unknown): v is Size => {
  if (typeof v !== "object" || v === null) return false;
  const { width, height } = v as Record<string, unknown>;
  return typeof width === "number" && typeof height === "number" && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
};

/** The stage an event names; the audience reference size when it names none (US-052-AC5). */
export function resolveStage(stage: unknown): Size {
  return isSize(stage) ? { width: stage.width, height: stage.height } : { width: AUDIENCE_REFERENCE.width, height: AUDIENCE_REFERENCE.height };
}

export interface Fit {
  /** The one scale: as large as fits both ways. */
  scale: number;
  /** The scaled stage's top-left corner on the screen, which centres it. */
  left: number;
  top: number;
}

/** The scale and corner that put `stage` as large as fits, centred, on a `screen` of the given size. */
export function fit(stage: Size, screen: Size): Fit {
  const usable = screen.width > 0 && screen.height > 0;
  // A screen that has no size yet (not laid out) gets scale 1 at the corner, never NaN or infinity.
  if (!usable) return { scale: 1, left: 0, top: 0 };
  const scale = Math.min(screen.width / stage.width, screen.height / stage.height);
  return { scale, left: (screen.width - stage.width * scale) / 2, top: (screen.height - stage.height * scale) / 2 };
}
