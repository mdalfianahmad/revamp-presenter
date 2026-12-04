// Contract (US-004-AC6 rule), session 16: a `wheel` listener added with `{ passive: false }` on an
// element receives trusted wheel events with `deltaY` and `deltaMode`, can cancel them (so the
// scrollable box around it does not scroll), and `requestAnimationFrame` runs its callback. The
// live preview uses these to drive live text with the mouse wheel or trackpad
// (`src/host/preview/Preview.tsx`, `src/presenting/wheel.ts`; no PRD criterion: Alfian's request,
// 4 December 2026 — wheel scroll).
import { test, expect } from "../harness/fixtures";

test("No PRD criterion: Alfian's request, 4 December 2026 — wheel scroll: a non-passive wheel listener gets deltaY and deltaMode and can cancel the scroll (contract)", async ({ page, consoleErrors }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const outer = document.createElement("div");
    outer.id = "outer";
    outer.style.cssText = "position:fixed;left:0;top:0;width:300px;height:200px;overflow:auto;z-index:99999;background:#fff";
    const inner = document.createElement("div");
    inner.id = "inner";
    inner.style.cssText = "width:300px;height:2000px";
    outer.appendChild(inner);
    document.body.appendChild(outer);
    const seen: { deltaY: number; deltaMode: number; cancelable: boolean }[] = [];
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    inner.addEventListener(
      "wheel",
      (e) => {
        seen.push({ deltaY: e.deltaY, deltaMode: e.deltaMode, cancelable: e.cancelable });
        e.preventDefault();
      },
      { passive: false },
    );
  });
  await page.mouse.move(150, 100);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __seen: unknown[] }).__seen.length)).toBeGreaterThan(0);
  const result = await page.evaluate(
    () =>
      new Promise<{ seen: { deltaY: number; deltaMode: number; cancelable: boolean }[]; scrollTop: number; frame: boolean }>((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve({
              seen: (window as unknown as { __seen: { deltaY: number; deltaMode: number; cancelable: boolean }[] }).__seen,
              scrollTop: document.getElementById("outer")!.scrollTop,
              frame: true,
            }),
          ),
        );
      }),
  );
  expect(result.frame).toBe(true);
  expect(result.seen.reduce((a, s) => a + s.deltaY, 0)).toBe(100);
  expect(result.seen.every((s) => s.deltaMode === 0 && s.cancelable)).toBe(true);
  expect(result.scrollTop).toBe(0);
  expect(consoleErrors).toEqual([]);
});
