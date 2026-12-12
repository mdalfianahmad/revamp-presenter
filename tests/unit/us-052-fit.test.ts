// US-052 pure rules of the tablet page: where the stage goes on the screen, and which stage size is used.
import { describe, expect, test } from "vitest";
import { fit, resolveStage } from "../../src/remote/fit";
import { AUDIENCE_REFERENCE } from "../../src/presenting/limits";

const STAGE = { width: 1920, height: 1080 };

describe("US-052 fit", () => {
  for (const [w, h, scale, left, top] of [
    [1280, 800, 1280 / 1920, 0, 40],
    [800, 1280, 800 / 1920, 0, (1280 - 450) / 2],
    [2000, 1200, 2000 / 1920, 0, (1200 - 1125) / 2],
    [1024, 600, 1024 / 1920, 0, (600 - 576) / 2],
  ] as const) {
    test(`US-052-AC2: a 1920x1080 stage on a ${w}x${h} screen is one scale of ${scale.toFixed(4)}, as large as fits, centred`, () => {
      const f = fit(STAGE, { width: w, height: h });
      expect(f.scale).toBeCloseTo(scale, 10);
      expect(f.left).toBeCloseTo(left, 6);
      expect(f.top).toBeCloseTo(top, 6);
      // It touches two opposite edges and is centred on the other axis.
      const [sw, sh] = [STAGE.width * f.scale, STAGE.height * f.scale];
      const touchesWidth = Math.abs(sw - w) < 1e-6;
      const touchesHeight = Math.abs(sh - h) < 1e-6;
      expect(touchesWidth || touchesHeight).toBe(true);
      expect(f.left * 2 + sw).toBeCloseTo(w, 6);
      expect(f.top * 2 + sh).toBeCloseTo(h, 6);
    });
  }

  test("US-052-AC2: a screen with no size (not laid out yet) gives a scale that draws nothing wrong, never NaN or infinity", () => {
    for (const s of [{ width: 0, height: 0 }, { width: 100, height: 0 }, { width: -5, height: 50 }]) {
      const f = fit(STAGE, s);
      expect(Number.isFinite(f.scale) && Number.isFinite(f.left) && Number.isFinite(f.top)).toBe(true);
      expect(f.scale).toBeGreaterThan(0);
    }
  });
});

describe("US-052 stage size", () => {
  test("US-052-AC5: a null stage uses the audience reference size owned by src/presenting/limits.ts", () => {
    expect(resolveStage(null)).toEqual({ width: AUDIENCE_REFERENCE.width, height: AUDIENCE_REFERENCE.height });
    expect(resolveStage(undefined)).toEqual(AUDIENCE_REFERENCE);
  });

  test("US-052-AC5: a stage that is not two positive finite numbers also uses the reference size; a good one is used as given", () => {
    for (const bad of [{}, { width: 0, height: 10 }, { width: 10, height: -1 }, { width: "1920", height: 1080 }, { width: Infinity, height: 5 }, [], "x", 7]) {
      expect(resolveStage(bad), JSON.stringify(bad)).toEqual(AUDIENCE_REFERENCE);
    }
    expect(resolveStage({ width: 1920, height: 1080 })).toEqual({ width: 1920, height: 1080 });
    expect(resolveStage({ width: 1366.5, height: 768 })).toEqual({ width: 1366.5, height: 768 });
  });
});
