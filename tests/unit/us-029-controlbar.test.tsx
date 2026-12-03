// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { INITIAL_PRESENTING, presentingReducer, type PresentingAction } from "../../src/presenting/reducer";
import { setTextMeasure } from "../../src/presenting/metrics";
import { QURAN_SCALE, TEXT_ZOOM } from "../../src/presenting/limits";
import type { AudienceView, LiveContent, PresentingState } from "../../src/presenting/types";
import { click } from "./helpers/render-shell";
import { FIXTURES, liveState, view, type FixtureKind } from "./helpers/presenting";
import { held, publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";

afterEach(() => {
  resetFixtures();
  setTextMeasure(null);
});

const NAMES = ["Previous", "Next", "Scroll up", "Scroll down", "Zoom out", "Zoom in", "Black", "Stop", "Keyboard: on"];
const bar = () => document.querySelector<HTMLElement>("[data-control-bar]");
const barButtons = () => Array.from(bar()!.querySelectorAll("button"));
const snap = (mem: { snapshot(): unknown }) => mem.snapshot() as AudienceView;
const payloadOf = (s: PresentingState) => s.live!.payload as unknown as Record<string, number>;

function run(state: PresentingState, ...actions: PresentingAction[]) {
  return actions.reduce(presentingReducer, state);
}
function withPayload(kind: FixtureKind, patch: Record<string, unknown>, audience: "live" | "black" = "live"): PresentingState {
  const s = liveState(kind, audience);
  Object.assign(s.live!.payload, patch);
  return s;
}

describe("US-029 live control bar: reducer", () => {
  test("US-029-AC4: previous and next change the slide, PDF page or Quran page by one, clamped at the ends", () => {
    expect(payloadOf(run(liveState("slides"), { type: "page", delta: 1 })).index).toBe(1);
    expect(payloadOf(run(liveState("slides"), { type: "page", delta: 1 }, { type: "page", delta: 1 }, { type: "page", delta: 1 })).index).toBe(2);
    expect(payloadOf(run(liveState("slides"), { type: "page", delta: -1 })).index).toBe(0);
    expect(payloadOf(run(liveState("pdf"), { type: "page", delta: 1 })).page).toBe(2);
    expect(payloadOf(run(withPayload("pdf", { page: 3 }), { type: "page", delta: 1 })).page).toBe(3);
    expect(payloadOf(run(liveState("pdf"), { type: "page", delta: -1 })).page).toBe(1);
    expect(payloadOf(run(liveState("quran"), { type: "page", delta: 1 })).page).toBe(1);
    expect(payloadOf(run(liveState("quran"), { type: "page", delta: 1 }, { type: "page", delta: 1 })).page).toBe(1);
    expect(payloadOf(run(withPayload("quran", { page: 1 }), { type: "page", delta: -1 })).page).toBe(0);
  });

  test("US-029-AC4: scroll moves live text by 25 percent of the audience viewport height, clamped at top and bottom", () => {
    const metrics = { viewport: 720, content: 3000 }; // range 2280
    const down = run(liveState("text"), { type: "scroll", viewports: 0.25, metrics });
    expect(payloadOf(down).scroll).toBeCloseTo(180 / 2280, 10);
    const twice = run(down, { type: "scroll", viewports: 0.25, metrics });
    expect(payloadOf(twice).scroll * 2280).toBeCloseTo(360, 8);
    expect(payloadOf(run(twice, { type: "scroll", viewports: -0.25, metrics })).scroll * 2280).toBeCloseTo(180, 8);
    expect(payloadOf(run(liveState("text"), { type: "scroll", viewports: -0.25, metrics })).scroll).toBe(0);
    expect(payloadOf(run(withPayload("text", { scroll: 0.99 }), { type: "scroll", viewports: 0.25, metrics })).scroll).toBe(1);
  });

  test("US-029-AC4: scroll does nothing when the text fits on screen or cannot be measured", () => {
    const fits = liveState("text");
    expect(run(fits, { type: "scroll", viewports: 0.25, metrics: { viewport: 720, content: 500 } })).toBe(fits);
    expect(run(fits, { type: "scroll", viewports: 0.25, metrics: null })).toBe(fits);
  });

  test("US-029-AC4: zoom changes live text by 20 between 100 and 260", () => {
    const z = (s: PresentingState) => payloadOf(s).zoom;
    expect(z(run(liveState("text"), { type: "zoom", delta: 1 }))).toBe(180);
    expect(z(run(liveState("text"), { type: "zoom", delta: -1 }))).toBe(140);
    expect(z(run(withPayload("text", { zoom: 260 }), { type: "zoom", delta: 1 }))).toBe(TEXT_ZOOM.max);
    expect(z(run(withPayload("text", { zoom: 100 }), { type: "zoom", delta: -1 }))).toBe(TEXT_ZOOM.min);
    const all = Array.from({ length: 12 }, () => ({ type: "zoom", delta: 1 }) as PresentingAction);
    expect(z(run(withPayload("text", { zoom: 100 }), ...all))).toBe(260);
  });

  test("US-029-AC4: zoom changes live Quran by 10 between 60 and 160", () => {
    const z = (s: PresentingState) => payloadOf(s).scale;
    expect(z(run(liveState("quran"), { type: "zoom", delta: 1 }))).toBe(110);
    expect(z(run(liveState("quran"), { type: "zoom", delta: -1 }))).toBe(90);
    expect(z(run(withPayload("quran", { scale: 160 }), { type: "zoom", delta: 1 }))).toBe(QURAN_SCALE.max);
    expect(z(run(withPayload("quran", { scale: 60 }), { type: "zoom", delta: -1 }))).toBe(QURAN_SCALE.min);
  });

  test("US-029-AC3: actions that do not apply to the live kind change nothing", () => {
    const m = { viewport: 720, content: 3000 };
    for (const kind of ["slides", "pdf", "quran", "image"] as const) {
      const s = liveState(kind);
      expect(run(s, { type: "scroll", viewports: 0.25, metrics: m }), kind).toBe(s);
    }
    for (const kind of ["text", "image"] as const) {
      const s = liveState(kind);
      expect(run(s, { type: "page", delta: 1 }), kind).toBe(s);
      expect(run(s, { type: "page", delta: -1 }), kind).toBe(s);
    }
    for (const kind of ["slides", "pdf", "image"] as const) {
      const s = liveState(kind);
      expect(run(s, { type: "zoom", delta: 1 }), kind).toBe(s);
    }
    expect(run(INITIAL_PRESENTING, { type: "page", delta: 1 }, { type: "zoom", delta: 1 }, { type: "scroll", viewports: 0.25, metrics: m })).toBe(INITIAL_PRESENTING);
  });
});

describe("US-029 live control bar: host", () => {
  test("US-029-AC1: the bar is absent while idle", async () => {
    await renderPresentingShell();
    expect(bar()).toBeNull();
  });

  for (const audience of ["live", "black"] as const) {
    test(`US-029-AC1: the bar is present while ${audience}, on every host screen including Settings`, async () => {
      await renderPresentingShell({ seed: view(liveState("slides", audience)) });
      const visit: (() => void)[] = [
        () => undefined,
        () => click("REVAMP"),
        () => click("READ"),
        () => click("Home"),
        () => { click("REVAMP"); click("CLASS"); click("Doa after class"); },
        () => click("Settings"),
        () => click("Quran"),
        () => click("Sunnah"),
        () => { click("Home"); click("BTB"); },
      ];
      for (const go of visit) {
        go();
        expect(bar()).not.toBeNull();
      }
    });
  }

  test("US-029-AC2: the bar shows the live title and the nine controls in order", async () => {
    await renderPresentingShell({ seed: view(liveState("text")) });
    expect(within(bar()!).getByText(FIXTURES.text.title)).toBeTruthy();
    expect(barButtons().map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(NAMES);
  });

  const ENABLED: Record<FixtureKind, string[]> = {
    slides: ["Previous", "Next"],
    pdf: ["Previous", "Next"],
    quran: ["Previous", "Next", "Zoom out", "Zoom in"],
    text: ["Scroll up", "Scroll down", "Zoom out", "Zoom in"],
    image: [],
  };
  for (const kind of Object.keys(ENABLED) as FixtureKind[]) {
    test(`US-029-AC3: for ${kind}, only the controls that apply are enabled`, async () => {
      await renderPresentingShell({ seed: view(liveState(kind)) });
      const six = NAMES.slice(0, 6);
      for (const name of six) {
        const b = screen.getByRole("button", { name });
        expect(b.hasAttribute("disabled"), `${kind} ${name}`).toBe(!ENABLED[kind].includes(name));
      }
      for (const name of ["Black", "Stop", "Keyboard: on"]) {
        expect(within(bar()!).getByRole("button", { name }).hasAttribute("disabled")).toBe(false);
      }
    });
  }

  test("US-029-AC4: Next and Previous on the bar change the live slide by one", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("slides")) });
    click("Next");
    expect((snap(shell.mem).live!.payload as { index: number }).index).toBe(1);
    click("Next");
    click("Next");
    expect((snap(shell.mem).live!.payload as { index: number }).index).toBe(2);
    click("Previous");
    expect((snap(shell.mem).live!.payload as { index: number }).index).toBe(1);
  });

  test("US-029-AC4: Scroll and Zoom on the bar move and zoom the live text", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("text")) });
    // Registered after the preview's own measurer (jsdom has no layout), so it is the one used.
    setTextMeasure(() => ({ viewport: 720, content: 3000 }));
    click("Scroll down");
    expect((snap(shell.mem).live!.payload as { scroll: number }).scroll * 2280).toBeCloseTo(180, 8);
    click("Scroll up");
    click("Scroll up");
    expect((snap(shell.mem).live!.payload as { scroll: number }).scroll).toBe(0);
    click("Zoom in");
    expect((snap(shell.mem).live!.payload as { zoom: number }).zoom).toBe(180);
    click("Zoom out");
    click("Zoom out");
    expect((snap(shell.mem).live!.payload as { zoom: number }).zoom).toBe(140);
  });

  test("US-029-AC5: bar actions change only the live content; the host's view of the same content is unchanged", async () => {
    const shell = await renderPresentingShell();
    click("REVAMP");
    click("CLASS");
    click("Doa after class");
    click("Send to screen");
    const mine = structuredClone(held.page) as LiveContent;
    const privateText = document.querySelector("[data-host-private]")!.textContent;
    const before = publishes(shell.mem);
    click("Next");
    click("Next");
    expect((snap(shell.mem).live!.payload as { index: number }).index).toBe(2);
    expect(publishes(shell.mem)).toBe(before + 2);
    expect(held.page).toEqual(mine);
    expect(document.querySelector("[data-host-private]")!.textContent).toBe(privateText);
    expect(document.querySelector("[data-fixture-view]")!.getAttribute("data-host-step")).toBe("0");
  });

  test("US-029-AC6: every bar control is a button with an accessible name and the 44 px target class", async () => {
    await renderPresentingShell({ seed: view(liveState("quran")) });
    const buttons = barButtons();
    expect(buttons).toHaveLength(9);
    for (const b of buttons) {
      expect(b.tagName).toBe("BUTTON");
      expect(b.getAttribute("type")).toBe("button");
      const name = b.getAttribute("aria-label") ?? b.textContent;
      expect(name && name.trim().length > 0).toBe(true);
      expect(screen.getAllByRole("button", { name: name! }).includes(b)).toBe(true);
      expect(b.className).toContain("control-bar__button");
    }
  });

  test("US-029-AC4: bar actions on an idle state are impossible (no bar) and change nothing", async () => {
    const shell = await renderPresentingShell();
    const s = snap(shell.mem);
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    fireEvent.keyDown(window, { key: "x" });
    expect(snap(shell.mem)).toEqual(s);
  });
});
