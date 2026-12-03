// @vitest-environment jsdom
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ShellApp } from "../../src/app/shell/ShellApp";
import { AudienceApp } from "../../src/audience/main";
import type { AppConfig } from "../../src/config/schema";
import { seedConfig } from "../../src/config/seed";
import { createMemoryBridge, type MemoryBridge } from "../../src/platform/memory";
import type { MonitorReport } from "../../src/displays/types";
import { configText, FIXED_CLOCK } from "./helpers/render-shell";
import { LAPTOP, PROJECTOR, TV, mon, report } from "./helpers/displays";

const INVALID = "Use 100 to 260 in steps of 20";

async function openDisplaySettings(options: { monitors?: MonitorReport; edit?: (c: AppConfig) => void; withAudience?: boolean } = {}) {
  const mem: MemoryBridge = createMemoryBridge(null, {
    files: { "config.json": configText(options.edit) },
    monitors: options.monitors ?? report([LAPTOP, PROJECTOR, TV]),
  });
  const utils = render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  const card = await waitFor(() => {
    const c = document.querySelector<HTMLElement>('[data-card="display"]');
    expect(c).not.toBeNull();
    return c!;
  });
  // The monitor list is read when the card opens.
  await waitFor(() => expect(mem.monitorReads()).toBeGreaterThan(0));
  await act(async () => undefined);
  return { mem, card, ...utils };
}

const saved = (mem: MemoryBridge) => JSON.parse(mem.files()["config.json"]) as AppConfig;
const saves = (mem: MemoryBridge) => mem.mutations.filter((m) => m === "configSave").length;
const field = (card: HTMLElement, name: string) => card.querySelector<HTMLInputElement & HTMLSelectElement>(`[data-field="${name}"]`)!;
const optionTexts = (select: HTMLSelectElement) => Array.from(select.options).map((o) => o.textContent);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });

afterEach(() => vi.useRealTimers());

describe("US-040-AC1: Present to lists Auto plus each connected monitor by name and size, and saves display.target", () => {
  test("US-040-AC1: the options are Auto, then every connected monitor with its name and size", async () => {
    const { card } = await openDisplaySettings();
    const select = field(card, "present-to") as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(optionTexts(select)).toEqual(["Auto", "Built-in 1440×900", "Projector 1920×1080", "Hall TV 1920×1080"]);
    expect(select.value).toBe("auto");
  });

  test("US-040-AC1: choosing a monitor saves its name in display.target; choosing Auto saves auto", async () => {
    const { card, mem } = await openDisplaySettings();
    const select = field(card, "present-to") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "Projector" } });
    await settle();
    expect(saved(mem).display.target).toBe("Projector");
    expect(select.value).toBe("Projector");
    fireEvent.change(select, { target: { value: "auto" } });
    await settle();
    expect(saved(mem).display.target).toBe("auto");
  });

  test("US-040-AC1: two monitors with one name are listed apart, and each saves its own id", async () => {
    const { card, mem } = await openDisplaySettings({ monitors: report([mon("DELL", 0, true), mon("DELL", 1920)]) });
    const select = field(card, "present-to") as HTMLSelectElement;
    expect(select.options).toHaveLength(3);
    const values = Array.from(select.options).map((o) => o.value);
    expect(new Set(values).size).toBe(3);
    fireEvent.change(select, { target: { value: values[2] } });
    await settle();
    expect(saved(mem).display.target).toBe(values[2]);
    expect(values[2]).toContain("1920,0");
  });

  test("US-040-AC1: a saved monitor that is not connected stays visible as the choice, marked not connected, and is not lost", async () => {
    const { card, mem } = await openDisplaySettings({ monitors: report([LAPTOP]), edit: (c) => (c.display.target = "Old projector") });
    const select = field(card, "present-to") as HTMLSelectElement;
    expect(optionTexts(select)).toEqual(["Auto", "Built-in 1440×900", "Old projector (not connected)"]);
    expect(select.value).toBe("Old projector");
    expect(saves(mem)).toBe(0);
    expect(saved(mem).display.target).toBe("Old projector");
  });

  test("US-040-AC1: the list follows plugs and unplugs every 2 seconds", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { card, mem } = await openDisplaySettings({ monitors: report([LAPTOP]) });
    const select = field(card, "present-to") as HTMLSelectElement;
    expect(select.options).toHaveLength(2);
    mem.setMonitors(report([LAPTOP, PROJECTOR]));
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    await settle();
    expect(select.options).toHaveLength(3);
  });

  test("US-040-AC1: with a newer config (read-only) the control shows but cannot change the setting", async () => {
    const mem = createMemoryBridge(null, { files: { "config.json": JSON.stringify({ ...seedConfig(), configVersion: 999 }) }, monitors: report([LAPTOP, PROJECTOR]) });
    render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} />);
    await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
    fireEvent.click(document.querySelector('[data-rail="settings"]')!);
    const card = await waitFor(() => document.querySelector<HTMLElement>('[data-card="display"]')!);
    expect(field(card, "present-to").disabled).toBe(true);
    expect(card.querySelector<HTMLInputElement>('[data-field="fallback"]')!.disabled).toBe(true);
    expect(field(card, "idle-screen").disabled).toBe(true);
    expect(field(card, "text-size").readOnly).toBe(true);
  });
});

describe("US-040-AC2: No second display: open big window instead saves display.fallbackWindow", () => {
  test("US-040-AC2: the checkbox shows the saved value and saves each change", async () => {
    const { card, mem } = await openDisplaySettings();
    const box = card.querySelector<HTMLInputElement>('[data-field="fallback"]')!;
    expect(box.type).toBe("checkbox");
    expect(card.textContent).toContain("No second display: open big window instead");
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await settle();
    expect(saved(mem).display.fallbackWindow).toBe(false);
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await settle();
    expect(saved(mem).display.fallbackWindow).toBe(true);
  });
});

describe("US-040-AC3: Idle screen offers None, Revamp, Relite, BTB and saves idle.screen", () => {
  test("US-040-AC3: the four choices, in that order, with the programme names of the Home screen", async () => {
    const { card } = await openDisplaySettings();
    const select = field(card, "idle-screen") as HTMLSelectElement;
    expect(optionTexts(select).map((t) => t?.toLowerCase())).toEqual(["none", "revamp", "relite", "btb"]);
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["none", "revamp", "relite", "btb"]);
    expect(select.value).toBe("revamp");
  });

  test("US-040-AC3: each choice is saved in idle.screen", async () => {
    const { card, mem } = await openDisplaySettings();
    const select = field(card, "idle-screen") as HTMLSelectElement;
    for (const v of ["relite", "btb", "none", "revamp"]) {
      fireEvent.change(select, { target: { value: v } });
      await settle();
      expect(saved(mem).idle.screen).toBe(v);
    }
  });

  test("US-040-AC3: the audience change request reaches the bridge within 500 ms of the choice, through the shipped shell, card, config store and presenting provider (injected clock)", async () => {
    // Only the injected clock moves time: every timer the path could wait on (setTimeout,
    // setInterval) is faked and advanced together with it, 10 ms at a time.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const BASE = Date.parse("2026-12-03T10:00:00.000Z");
    let t = 0;
    const clock = { now: () => new Date(BASE + t) };
    const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const tick = (ms: number) => act(async () => { t += ms; await vi.advanceTimersByTimeAsync(ms); });
    const mem = createMemoryBridge(null, { files: { "config.json": configText() }, monitors: report([LAPTOP, PROJECTOR]) });
    // The host bridge as the shipped shell gets it; each audience change request is time-stamped
    // with the injected clock as it reaches the bridge.
    const requests: { at: number; idleScreen: unknown }[] = [];
    const host = { ...mem.host, publishPresenting: (v: unknown) => {
      requests.push({ at: t, idleScreen: (v as { idleScreen?: unknown }).idleScreen });
      return mem.host.publishPresenting(v as Parameters<typeof mem.host.publishPresenting>[0]);
    } };
    render(<ShellApp bridge={host} clock={clock} />);
    const audience = render(<AudienceApp bridge={mem.audience} />);
    for (let i = 0; i < 20 && !document.querySelector("[data-view]"); i++) await flush();
    fireEvent.click(document.querySelector('[data-rail="settings"]')!);
    for (let i = 0; i < 20 && !document.querySelector('[data-card="display"]'); i++) await flush();
    const card = document.querySelector<HTMLElement>('[data-card="display"]')!;
    expect(card).not.toBeNull();
    const logo = () => audience.container.querySelector<HTMLImageElement>("[data-audience-plate] img")?.getAttribute("src") ?? null;
    expect(logo()).toContain("revamp");
    expect(requests[requests.length - 1]?.idleScreen).toBe("revamp");

    for (const [choice, check] of [
      ["btb", () => expect(logo()).toContain("btb")],
      ["none", () => expect(audience.container.querySelector("[data-audience-plate]")).toBeNull()],
    ] as const) {
      const asked = t;
      const before = requests.length;
      fireEvent.change(field(card, "idle-screen"), { target: { value: choice } });
      const reached = () => requests.slice(before).find((r) => r.idleScreen === choice);
      for (let waited = 0; !reached() && waited < 500; waited += 10) await tick(10);
      expect(reached(), `a request with idle screen ${choice} reached the bridge`).toBeDefined();
      expect(reached()!.at - asked).toBeLessThanOrEqual(500);
      await flush();
      expect(JSON.parse(mem.files()["config.json"]).idle.screen).toBe(choice);
      // The audience page (shipped renderer, same channel) shows it.
      check();
      expect(audience.container.querySelector('[data-audience-screen="idle"]')).not.toBeNull();
    }
  });
});

describe("US-040-AC4: Default page text size saves on Enter or on leaving the field, never per keystroke", () => {
  test("US-040-AC4: typing 1, 16, 160 saves only 160, once, when the field is left", async () => {
    const { card, mem } = await openDisplaySettings({ edit: (c) => (c.text.defaultZoom = 120) });
    const input = field(card, "text-size");
    expect(input.value).toBe("120");
    const before = saves(mem);
    for (const typed of ["1", "16", "160"]) {
      fireEvent.change(input, { target: { value: typed } });
      await settle();
      expect(saves(mem)).toBe(before);
      expect(saved(mem).text.defaultZoom).toBe(120);
    }
    fireEvent.blur(input);
    await settle();
    expect(saves(mem)).toBe(before + 1);
    expect(saved(mem).text.defaultZoom).toBe(160);
  });

  test("US-040-AC4: Enter saves, and Enter followed by leaving the field saves once", async () => {
    const { card, mem } = await openDisplaySettings();
    const input = field(card, "text-size");
    const before = saves(mem);
    fireEvent.change(input, { target: { value: "220" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await settle();
    expect(saved(mem).text.defaultZoom).toBe(220);
    fireEvent.blur(input);
    await settle();
    expect(saves(mem)).toBe(before + 1);
  });

  test("US-040-AC4: all valid sizes are accepted: 100 to 260 in steps of 20, and the number is saved as a number", async () => {
    const { card, mem } = await openDisplaySettings();
    const input = field(card, "text-size");
    for (const n of [100, 120, 140, 180, 200, 220, 240, 260, 160]) {
      fireEvent.change(input, { target: { value: String(n) } });
      fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(saved(mem).text.defaultZoom).toBe(n);
      expect(input.getAttribute("aria-invalid")).toBe("false");
    }
  });
});

describe("US-040-AC5: an invalid text size shows the message inline and the saved value stays", () => {
  test.each([["empty", ""], ["90", "90"], ["165", "165"], ["abc", "abc"], ["280", "280"], ["negative", "-100"], ["decimal", "160.0"], ["spaces", " 160"], ["percent", "160%"], ["zero-padded text", "0160x"]])(
    "US-040-AC5: %s is refused with the message, nothing is saved, the saved value is unchanged",
    async (_name, typed) => {
      const { card, mem } = await openDisplaySettings({ edit: (c) => (c.text.defaultZoom = 140) });
      const input = field(card, "text-size");
      const before = saves(mem);
      fireEvent.change(input, { target: { value: typed } });
      fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(card.textContent).toContain(INVALID);
      expect(card.querySelector('[role="alert"]')?.textContent).toBe(INVALID);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(saves(mem)).toBe(before);
      expect(saved(mem).text.defaultZoom).toBe(140);
      // Leaving the field with the same bad draft does not save either.
      fireEvent.blur(input);
      await settle();
      expect(saves(mem)).toBe(before);
      expect(saved(mem).text.defaultZoom).toBe(140);
    },
  );

  test("US-040-AC5: a valid size afterwards clears the message and saves", async () => {
    const { card, mem } = await openDisplaySettings();
    const input = field(card, "text-size");
    fireEvent.change(input, { target: { value: "165" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(card.textContent).toContain(INVALID);
    fireEvent.change(input, { target: { value: "180" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await settle();
    expect(card.textContent).not.toContain(INVALID);
    expect(saved(mem).text.defaultZoom).toBe(180);
  });
});

describe("US-040-AC6: Settings is never on the audience display and has no Send to screen", () => {
  test("US-040-AC6: while Settings is open the host offers no Send to screen and nothing from Settings reaches the audience", async () => {
    const mem = createMemoryBridge(null, { files: { "config.json": configText() }, monitors: report([LAPTOP, PROJECTOR]) });
    render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} />);
    const audience = render(<AudienceApp bridge={mem.audience} />);
    await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
    fireEvent.click(document.querySelector('[data-rail="settings"]')!);
    await waitFor(() => expect(document.querySelector('[data-card="display"]')).not.toBeNull());
    expect(document.querySelector("[data-send-to-screen]")).toBeNull();
    expect(Array.from(document.querySelectorAll("button")).some((b) => /send to screen/i.test(b.textContent ?? ""))).toBe(false);
    // The rail Present button has nothing to send from Settings.
    const present = document.querySelector<HTMLButtonElement>('[data-rail="present"]');
    expect(present === null || present.disabled).toBe(true);
    // The audience page shows no Settings control: only its idle screen.
    expect(audience.container.querySelector("input, select, button, [data-card]")).toBeNull();
    expect(audience.container.querySelector('[data-audience-screen="idle"]')).not.toBeNull();
    expect(audience.container.textContent).toBe("");
  });
});
