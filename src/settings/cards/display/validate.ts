/** Default page text size (US-040-AC4, AC5): whole numbers from 100 to 260 in steps of 20. */
import { TEXT_ZOOM } from "../../../presenting/limits";

/** The number a draft stands for, or null when it is not an accepted size. */
export function parseTextSize(draft: string): number | null {
  if (!/^[0-9]{1,4}$/.test(draft)) return null;
  const n = Number(draft);
  if (n < TEXT_ZOOM.min || n > TEXT_ZOOM.max || (n - TEXT_ZOOM.min) % TEXT_ZOOM.step !== 0) return null;
  return n;
}
