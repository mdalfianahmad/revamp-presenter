// @vitest-environment jsdom
// Session 16. No PRD criterion: Alfian's request, 4 December 2026 — wheel on audience window
// ("Also audience screen"; US-001-AC3 amended with his approval the same day). The audience page
// forwards only a wheel intent through the bridge and changes nothing itself; the host feeds the
// intent into the same wheel driver and reducer as the wheel over its preview.
import { afterEach, describe, expect, test } from "vitest";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { createMemoryBridge } from "../../src/platform/memory";
import { AudienceApp } from "../../src/audience/main";
import { setTextMeasure } from "../../src/presenting/metrics";
import type { AudienceView } from "../../src/presenting/types";
import { liveState, view, type FixtureKind } from "./helpers/presenting";
import { renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";

const N = "No PRD criterion: Alfian's request, 4 December 2026 — wheel on audience window";

afterEach(() => {
  resetFixtures();
  setTextMeasure(null);
});

async function audienceWith(seed: unknown) {
  const mem = createMemoryBridge(seed);
  const intents: unknown[] = [];
  await mem.host.onAudienceWheel((i) => intents.push(i));
  const before = structuredClone(mem.snapshot());
  const r = render(<AudienceApp bridge={mem.audience} />);
  // Let the audience page read the state it is given.
  await act(async () => undefined);
  return { mem, intents, before, container: r.container };
}

describe("S16 wheel on the audience window: the audience page", () => {
  test(`${N}: while text is live, a wheel over the audience window is forwarded as a wheel intent and nothing changes there`, async () => {
    const { mem, intents, before, container } = await audienceWith(view(liveState("text")));
    fireEvent.wheel(container.querySelector("[data-audience-screen]")!, { deltaY: 120, deltaMode: 0 });
    fireEvent.wheel(window, { deltaY: -3, deltaMode: 1 });
    expect(intents).toEqual([
      { deltaY: 120, deltaMode: 0 },
      { deltaY: -3, deltaMode: 1 },
    ]);
    expect(mem.snapshot()).toEqual(before);
    expect(mem.mutations).toEqual([]);
  });

  test(`${N}: while black with text it is forwarded too (the host decides)`, async () => {
    const { intents } = await audienceWith(view(liveState("text", "black")));
    fireEvent.wheel(window, { deltaY: 100 });
    expect(intents).toEqual([{ deltaY: 100, deltaMode: 0 }]);
  });

  test(`${N}: nothing is forwarded while idle or when the live kind is not text`, async () => {
    for (const seed of [null, ...(["slides", "pdf", "quran", "image"] as FixtureKind[]).map((k) => view(liveState(k)))]) {
      const { intents, container } = await audienceWith(seed);
      fireEvent.wheel(window, { deltaY: 100 });
      fireEvent.wheel(container.firstElementChild!, { deltaY: 100 });
      expect(intents).toEqual([]);
    }
  });

  test(`${N}: clicks and key presses are never forwarded`, async () => {
    const { mem, intents, before, container } = await audienceWith(view(liveState("text")));
    for (const t of [window, document.body, ...container.querySelectorAll("*")] as (Window | Element)[]) {
      fireEvent.click(t);
      fireEvent.pointerDown(t);
      for (const key of ["ArrowDown", "PageDown", " "]) fireEvent.keyDown(t, { key });
    }
    expect(intents).toEqual([]);
    expect(mem.snapshot()).toEqual(before);
  });
});

describe("S16 wheel on the audience window: the host", () => {
  const metrics = { viewport: 720, content: 3600 };
  const scrollOf = (s: unknown) => ((s as AudienceView).live!.payload as { scroll: number }).scroll;

  test(`${N}: the host feeds a forwarded intent to its wheel driver: live text scrolls in proportion`, async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("text")) });
    setTextMeasure(() => metrics);
    await act(async () => {
      await shell.mem.audience.sendWheel({ deltaY: 100, deltaMode: 0 });
    });
    // 100 px is 0.25 viewport: 180 px of a 2880 px range.
    await waitFor(() => expect(scrollOf(shell.mem.snapshot())).toBeCloseTo(180 / 2880, 10));
  });

  test(`${N}: with the presenting keyboard off the host ignores it`, async () => {
    const shell = await renderPresentingShell({ seed: { ...view(liveState("text")), keyboard: "off" } });
    setTextMeasure(() => metrics);
    await act(async () => {
      await shell.mem.audience.sendWheel({ deltaY: 400, deltaMode: 0 });
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(scrollOf(shell.mem.snapshot())).toBe(0);
  });

  test(`${N}: a malformed intent is ignored by the host`, async () => {
    const on = await renderPresentingShell({ seed: view(liveState("text")) });
    setTextMeasure(() => metrics);
    await act(async () => {
      await on.mem.audience.sendWheel({ deltaY: Number.NaN, deltaMode: 0 } as never);
      await on.mem.audience.sendWheel({ deltaY: 100, deltaMode: 7 } as never);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(scrollOf(on.mem.snapshot())).toBe(0);
  });
});
