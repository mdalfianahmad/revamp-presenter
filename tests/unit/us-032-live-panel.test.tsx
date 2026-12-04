// @vitest-environment jsdom
// The live preview panel (session 14). No PRD criterion: Alfian's request, 4 December 2026.
// The panel's collapsed/expanded choice is host UI state only: it never enters presenting or
// audience state and never publishes.
import { afterEach, describe, expect, test } from "vitest";
import { fireEvent } from "@testing-library/react";
import { liveState, view } from "./helpers/presenting";
import { publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";
import { livePanelPreviewSize, LIVE_PANEL_PREVIEW_STEPS } from "../../src/presenting/limits";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { resetLivePanel } from "../../src/host/preview/panel-state";

afterEach(() => {
  resetFixtures();
  resetLivePanel();
});

const toggle = () => document.querySelector<HTMLButtonElement>("[data-live-panel-toggle]")!;

describe("live preview panel", () => {
  test("panel sizes come from limits: 16:9 integers, 448 at 1280 wide, 256 at the host minimum, never growing as the window shrinks", () => {
    expect(livePanelPreviewSize(1280)).toEqual({ width: 448, height: 252 });
    expect(livePanelPreviewSize(1024)).toEqual({ width: 256, height: 144 });
    let last = Infinity;
    for (const w of [2560, 1920, 1600, 1440, 1280, 1200, 1152, 1100, 1024]) {
      const s = livePanelPreviewSize(w);
      expect(s.width * 9).toBe(s.height * 16);
      expect(s.width).toBeLessThanOrEqual(last);
      last = s.width;
    }
    expect(LIVE_PANEL_PREVIEW_STEPS.length).toBeGreaterThan(1);
  });

  test("while live the panel holds the preview and the status; idle shows none", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("slides")) });
    expect(document.querySelector("[data-live-panel] [data-preview]")).not.toBeNull();
    expect(document.querySelector("[data-live-panel] [data-status]")?.textContent).toBe("Live");
    expect(document.querySelectorAll("[data-preview]")).toHaveLength(1);
    expect(document.querySelectorAll("[data-status]")).toHaveLength(1);
    expect(toggle().textContent).toBe(PRESENTING_STRINGS.panel.collapse);
    shell.unmount();
    await renderPresentingShell();
    expect(document.querySelector("[data-live-panel]")).toBeNull();
    expect(document.querySelector("[data-live-panel-toggle]")).toBeNull();
    expect(document.querySelector(".topbar [data-preview]")).not.toBeNull();
  });

  test("collapse and expand never publish and never change the audience state", async () => {
    const { mem } = await renderPresentingShell({ seed: view(liveState("slides")) });
    const before = mem.snapshot();
    const n = publishes(mem);
    fireEvent.click(toggle());
    expect(document.querySelector("[data-live-panel]")).toBeNull();
    expect(document.querySelector(".topbar [data-preview]")).not.toBeNull();
    expect(toggle().textContent).toBe(PRESENTING_STRINGS.panel.expand);
    fireEvent.click(toggle());
    expect(document.querySelector("[data-live-panel]")).not.toBeNull();
    expect(publishes(mem)).toBe(n);
    expect(mem.snapshot()).toEqual(before);
    expect(JSON.stringify(mem.snapshot())).not.toMatch(/panel|collapse/i);
  });
});
