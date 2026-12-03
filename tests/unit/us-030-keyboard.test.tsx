// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { createEvent, fireEvent, screen } from "@testing-library/react";
import { presentingReducer } from "../../src/presenting/reducer";
import { setTextMeasure } from "../../src/presenting/metrics";
import { PRESENTING_KEYS, routeKey } from "../../src/presenting/keys";
import type { AudienceView } from "../../src/presenting/types";
import { click } from "./helpers/render-shell";
import { IDLE, liveState, view, type FixtureKind } from "./helpers/presenting";
import { hostKeys, publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";

afterEach(() => {
  resetFixtures();
  setTextMeasure(null);
});

const SIX = ["ArrowRight", "ArrowDown", "PageDown", "ArrowLeft", "ArrowUp", "PageUp"];
const snap = (mem: { snapshot(): unknown }) => mem.snapshot() as AudienceView;
const live = (mem: { snapshot(): unknown }) => snap(mem).live!.payload as unknown as Record<string, number>;

/** Dispatch a keydown at `target`; returns whether the default action was prevented. */
function key(key: string, target: Element | Window = document.body): boolean {
  const ev = createEvent.keyDown(target, { key, bubbles: true, cancelable: true });
  fireEvent(target, ev);
  return ev.defaultPrevented;
}

async function openFixtureLive(kind: FixtureKind, audience: "live" | "black" = "live") {
  const shell = await renderPresentingShell({ seed: view(liveState(kind, audience)) });
  click("REVAMP");
  click("CLASS");
  click("Doa after class");
  return shell;
}

describe("US-030 presenting keyboard: routing", () => {
  test("US-030-AC1: the six keys are Right, Down, Page Down (next) and Left, Up, Page Up (previous)", () => {
    expect([...PRESENTING_KEYS].sort()).toEqual([...SIX].sort());
  });

  test("US-030-AC1: for paged kinds the keys act as next and previous; for text Up/Down scroll 25 percent and Page Up/Down 90 percent; Left/Right do nothing", () => {
    for (const kind of ["slides", "pdf", "quran"] as const) {
      const s = liveState(kind);
      for (const k of ["ArrowRight", "ArrowDown", "PageDown"]) expect(routeKey(s, k, false)).toEqual({ to: "live", action: { type: "page", delta: 1 } });
      for (const k of ["ArrowLeft", "ArrowUp", "PageUp"]) expect(routeKey(s, k, false)).toEqual({ to: "live", action: { type: "page", delta: -1 } });
    }
    const t = liveState("text");
    expect(routeKey(t, "ArrowDown", false)).toEqual({ to: "live", action: { type: "scroll", viewports: 0.25 } });
    expect(routeKey(t, "ArrowUp", false)).toEqual({ to: "live", action: { type: "scroll", viewports: -0.25 } });
    expect(routeKey(t, "PageDown", false)).toEqual({ to: "live", action: { type: "scroll", viewports: 0.9 } });
    expect(routeKey(t, "PageUp", false)).toEqual({ to: "live", action: { type: "scroll", viewports: -0.9 } });
    expect(routeKey(t, "ArrowLeft", false)).toEqual({ to: "live", action: null });
    expect(routeKey(t, "ArrowRight", false)).toEqual({ to: "live", action: null });
    for (const k of SIX) expect(routeKey(liveState("image"), k, false)).toEqual({ to: "live", action: null });
  });

  test("US-030-AC3: in a text input the six keys go to the input, never to live content", () => {
    for (const k of SIX) expect(routeKey(liveState("slides"), k, true)).toEqual({ to: "input" });
  });

  test("US-030-AC4: with keyboard off the six keys go to the host view", () => {
    const off = { ...liveState("slides"), keyboard: "off" as const };
    for (const k of SIX) expect(routeKey(off, k, false)).toEqual({ to: "host" });
  });

  test("US-030-AC6: while idle the keys go to the host view whatever the keyboard setting", () => {
    for (const keyboard of ["on", "off"] as const) for (const k of SIX) expect(routeKey({ ...IDLE, keyboard }, k, false)).toEqual({ to: "host" });
  });

  test("US-030-AC7: while black the keys still go to the live content", () => {
    expect(routeKey(liveState("slides", "black"), "ArrowRight", false)).toEqual({ to: "live", action: { type: "page", delta: 1 } });
  });

  test("US-030-AC1: other keys always go to the host view", () => {
    for (const k of ["Enter", " ", "Home", "End", "Escape", "b", "Tab"]) expect(routeKey(liveState("slides"), k, false)).toEqual({ to: "host" });
  });
});

describe("US-030 presenting keyboard: host window", () => {
  test("US-030-AC1: while live with keyboard on, Right/Down/Page Down go next and Left/Up/Page Up go previous", async () => {
    const shell = await openFixtureLive("slides");
    key("ArrowRight");
    expect(live(shell.mem).index).toBe(1);
    key("ArrowDown");
    expect(live(shell.mem).index).toBe(2);
    key("ArrowLeft");
    expect(live(shell.mem).index).toBe(1);
    key("ArrowUp");
    expect(live(shell.mem).index).toBe(0);
    key("PageDown");
    expect(live(shell.mem).index).toBe(1);
    key("PageUp");
    expect(live(shell.mem).index).toBe(0);
  });

  test("US-030-AC1: for live text, Down/Up scroll by 25 percent and Page Down/Page Up by 90 percent of the viewport; Left/Right do nothing", async () => {
    const shell = await openFixtureLive("text");
    setTextMeasure(() => ({ viewport: 720, content: 5000 })); // range 4280; after the preview's measurer
    const px = () => live(shell.mem).scroll * 4280;
    key("ArrowDown");
    expect(px()).toBeCloseTo(180, 6);
    key("PageDown");
    expect(px()).toBeCloseTo(180 + 648, 6);
    key("ArrowUp");
    expect(px()).toBeCloseTo(648, 6);
    key("PageUp");
    expect(px()).toBeCloseTo(0, 6);
    const before = publishes(shell.mem);
    key("ArrowLeft");
    key("ArrowRight");
    expect(publishes(shell.mem)).toBe(before);
    expect(hostKeys).toEqual([]);
  });

  test("US-030-AC2: while live with keyboard on the six keys never reach the host view and their default (scroll) is prevented", async () => {
    await openFixtureLive("slides");
    const native: string[] = [];
    const view = document.querySelector("[data-fixture-view]")!;
    const onKey = (e: Event) => native.push((e as KeyboardEvent).key);
    view.addEventListener("keydown", onKey);
    document.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onKey);
    for (const k of SIX) expect(key(k, view), k).toBe(true);
    expect(hostKeys).toEqual([]);
    expect(native).toEqual([]);
  });

  test("US-030-AC2: while black with keyboard on the six keys still never reach the host view", async () => {
    await openFixtureLive("text", "black");
    for (const k of SIX) expect(key(k), k).toBe(true);
    expect(hostKeys).toEqual([]);
  });

  for (const field of ["data-fixture-input", "data-fixture-textarea", "data-fixture-editable"]) {
    test(`US-030-AC3: with the caret in a text field (${field}) the six keys go to the field, not to live content`, async () => {
      const shell = await openFixtureLive("slides");
      const input = document.querySelector<HTMLElement>(`[${field}]`)!;
      input.focus();
      const before = structuredClone(snap(shell.mem));
      const count = publishes(shell.mem);
      const reached: string[] = [];
      input.addEventListener("keydown", (e) => reached.push(e.key));
      for (const k of SIX) expect(key(k, input), k).toBe(false);
      expect(reached).toEqual(SIX);
      expect(snap(shell.mem)).toEqual(before);
      expect(publishes(shell.mem)).toBe(count);
      expect(hostKeys).toEqual([]);
    });
  }

  test("US-030-AC4: the toggle turns the keyboard off; the six keys then act on the host view only and the bar still drives live content", async () => {
    const shell = await openFixtureLive("slides");
    click("Keyboard: on");
    expect(snap(shell.mem).keyboard).toBe("off");
    const before = structuredClone(snap(shell.mem));
    for (const k of SIX) key(k);
    expect(hostKeys).toEqual(SIX);
    expect(snap(shell.mem)).toEqual(before);
    click("Next");
    expect(live(shell.mem).index).toBe(1);
    click("Keyboard: off");
    expect(snap(shell.mem).keyboard).toBe("on");
    key("ArrowRight");
    expect(live(shell.mem).index).toBe(2);
    expect(hostKeys).toEqual(SIX);
  });

  test("US-030-AC5: the toggle shows its state in text, not by colour alone", async () => {
    await openFixtureLive("pdf");
    const toggle = document.querySelector<HTMLElement>("[data-keyboard-toggle]")!;
    expect(toggle.textContent).toBe("Keyboard: on");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.textContent).toBe("Keyboard: off");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
  });

  test("US-030-AC6: keyboard is on after every Send", async () => {
    const shell = await openFixtureLive("slides");
    click("Keyboard: on");
    expect(snap(shell.mem).keyboard).toBe("off");
    click("Send to screen");
    expect(snap(shell.mem).keyboard).toBe("on");
    expect(screen.getByRole("button", { name: "Keyboard: on" })).toBeTruthy();
    const off = presentingReducer({ ...liveState("text"), keyboard: "off" }, { type: "send", content: liveState("pdf").live, screenAvailable: true });
    expect(off.keyboard).toBe("on");
  });

  test("US-030-AC6: while idle the keyboard setting has no effect: keys go to the host view and the toggle changes nothing", async () => {
    const shell = await renderPresentingShell({ seed: view({ ...IDLE, keyboard: "off" }) });
    click("REVAMP");
    click("CLASS");
    click("Doa after class");
    for (const k of SIX) expect(key(k)).toBe(true);
    expect(hostKeys).toEqual(SIX);
    expect(presentingReducer(IDLE, { type: "toggleKeyboard" })).toBe(IDLE);
    expect(snap(shell.mem).audience).toBe("idle");
  });

  test("US-030-AC7: while black the keys still move the live content", async () => {
    const shell = await openFixtureLive("pdf", "black");
    key("ArrowRight");
    key("PageDown");
    expect(live(shell.mem).page).toBe(3);
    expect(snap(shell.mem).audience).toBe("black");
    key("ArrowLeft");
    expect(live(shell.mem).page).toBe(2);
  });
});
