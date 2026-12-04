// @vitest-environment jsdom
// Session 17, Alfian's request of 4 December 2026: a "Resources" rail entry below Sunnah that
// opens the revamp.sg resources page embedded the way the Sunnah view embeds sunnah.com (the same
// native surface, `src-tauri/src/sunnah.rs`, modelled by the in-memory bridge). These tests mirror
// the US-037 / US-038 / US-028-AC7 tests for the new view, on the shipped host shell.
import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "@testing-library/react";
import { AudienceApp } from "../../src/audience/main";
import { seedConfig } from "../../src/config/seed";
import type { WindowCapture } from "../../src/platform/bridge";
import { RESOURCES_LOAD_LIMIT_MS } from "../../src/embed/limits";
import { buildInjectScript } from "../../src/sunnah/stylesheet";
import { liveState } from "./helpers/presenting";
import { act, CHALLENGE, fireEvent, openSunnah, railButton, renderSunnahShell, SEED_SUNNAH, waitFor, waitSunnah } from "./helpers/sunnah-shell";

const SEED = seedConfig().resourcesSite;
const URL0 = SEED.url;
const OK_PAGE = { status: 200, contentType: "text/html;charset=utf-8", body: "<!DOCTYPE html><title>Resources</title>" };
const PAGES = { [URL0]: OK_PAGE, [SEED_SUNNAH]: CHALLENGE };
const T0 = "2026-12-03T10:00:00.000Z";
const OFFLINE = "The resource library needs internet. Code RESOURCES-OFFLINE.";
const FAILED = "The resource library did not load. Code RESOURCES-LOAD.";
const NAV = "This address is not allowed in the resource library. Code RESOURCES-NAV.";
const AREA = { x: 92, y: 120, width: 1100, height: 600 };

const entry = (id: string) => document.querySelector(`[data-rail-entry="${id}"]`) as HTMLButtonElement | null;
const openResources = () => fireEvent.click(entry("resources")!);
const state = () => document.querySelector("[data-resources-state]")?.getAttribute("data-resources-state") ?? null;
const waitState = (s: string) => waitFor(() => expect(state()).toBe(s));
const message = () => document.querySelector("[data-resources-message]")?.textContent ?? null;
const retry = () => document.querySelector("[data-resources-retry]") as HTMLButtonElement | null;
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const shell = (o: Parameters<typeof renderSunnahShell>[0] = {}) => renderSunnahShell({ pages: PAGES, ...o });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function stubArea(rect = AREA) {
  const real = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.hasAttribute("data-resources-area")) return { ...rect, left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height, toJSON: () => rect } as DOMRect;
    return real.call(this);
  });
}

describe("No PRD criterion: Alfian's request, 4 December 2026 — Resources view", () => {
  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the seed holds the revamp.sg resources URL, both hosts it answers on, and hide selectors", () => {
    expect(SEED.url).toBe("https://www.revamp.sg/resources");
    // https://revamp.sg/resources answers 301 to https://www.revamp.sg/resources (checked 4 December 2026).
    expect(SEED.allowedHosts).toEqual(["www.revamp.sg", "revamp.sg"]);
    expect(SEED.hideSelectors.length).toBeGreaterThan(0);
    expect(seedConfig().rail.entries.map((e) => e.view)).toEqual(["resources", "qasidah"]);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the rail lists ... Sunnah, Resources, Qasidah, then Settings, with labels from config", async () => {
    await shell();
    const order = Array.from(document.querySelectorAll("nav.rail [data-rail], nav.rail [data-rail-entry]")).map((e) => e.getAttribute("data-rail") ?? e.getAttribute("data-rail-entry"));
    expect(order.slice(-4)).toEqual(["sunnah", "resources", "qasidah", "settings"]);
    expect(entry("resources")!.textContent).toBe("Resources");
    expect(entry("qasidah")!.textContent).toBe("Qasidah");
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: rail labels and order change with config, no rebuild", async () => {
    const { store } = await shell({ edit: (c) => (c.rail.entries = [{ view: "qasidah", label: "Fixture Q" }, { view: "resources", label: "Fixture R" }]) });
    const order = () => Array.from(document.querySelectorAll("nav.rail [data-rail-entry]")).map((e) => e.textContent);
    expect(order()).toEqual(["Fixture Q", "Fixture R"]);
    await act(async () => {
      await store().update((d) => {
        d.rail.entries[1].label = "Fixture R2";
      });
    });
    await waitFor(() => expect(order()).toEqual(["Fixture Q", "Fixture R2"]));
    fireEvent.click(entry("resources")!);
    await waitState("ready");
    expect(Array.from(document.querySelectorAll("[data-crumb]")).map((c) => c.textContent)).toContain("Fixture R2");
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: loads resourcesSite.url in one surface inside the host window, over the view area, shown once loaded", async () => {
    stubArea();
    const { mem } = await shell();
    expect(mem.sunnahSurface()).toBeNull();
    openResources();
    await waitState("ready");
    const surface = mem.sunnahSurface()!;
    expect(surface.window).toBe("host");
    expect(surface.url).toBe(URL0);
    expect(surface.bounds).toEqual(AREA);
    expect(surface.visible).toBe(true);
    expect(mem.sunnahOpens()).toBe(1);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the URL, hosts and selectors come from config", async () => {
    const url = "https://www.revamp.sg/fixture-resources";
    const { mem } = await shell({
      edit: (c) => {
        c.resourcesSite.url = url;
        c.resourcesSite.hideSelectors = [".Fixture"];
      },
      pages: { [url]: OK_PAGE },
    });
    openResources();
    await waitState("ready");
    expect(mem.sunnahSurface()!.url).toBe(url);
    expect(mem.sunnahSurface()!.script).toBe(buildInjectScript([".Fixture"]));
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the hide script from config runs after each page load, and a changed list applies at the next load", async () => {
    const { mem, store } = await shell();
    openResources();
    await waitState("ready");
    expect(mem.sunnahLoads()).toEqual([{ url: URL0, script: buildInjectScript(SEED.hideSelectors) }]);
    await act(async () => {
      await store().update((d) => {
        d.resourcesSite.hideSelectors = ["#other"];
      });
    });
    await waitFor(() => expect(mem.sunnahSurface()!.script).toBe(buildInjectScript(["#other"])));
    act(() => void mem.sunnahNavigate("https://www.revamp.sg/qasaid"));
    await waitFor(() => expect(mem.sunnahLoads()).toHaveLength(2));
    expect(mem.sunnahLoads()[1]).toEqual({ url: "https://www.revamp.sg/qasaid", script: buildInjectScript(["#other"]) });
    expect(mem.sunnahOpens()).toBe(1);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: navigation to a host not in resourcesSite.allowedHosts is blocked and logged with RESOURCES-NAV", async () => {
    const { mem } = await shell();
    openResources();
    await waitState("ready");
    let went = true;
    act(() => void (went = mem.sunnahNavigate("https://sunnah.com/")));
    expect(went).toBe(false);
    act(() => void (went = mem.sunnahNavigate("https://example.com/ads")));
    expect(went).toBe(false);
    expect(mem.sunnahSurface()!.url).toBe(URL0);
    await waitFor(() => expect(mem.logLines()).toEqual([`${T0} RESOURCES-NAV url=https://sunnah.com/`, `${T0} RESOURCES-NAV url=https://example.com/ads`]));
    expect(message()).toBeNull();
    // Both seeded hosts are allowed (revamp.sg redirects to www.revamp.sg).
    act(() => void (went = mem.sunnahNavigate("https://revamp.sg/resources")));
    expect(went).toBe(true);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: a resourcesSite.url on a host that is not allowed is never opened", async () => {
    const { mem } = await shell({ edit: (c) => (c.resourcesSite.url = "https://example.com/") });
    openResources();
    await waitState("blocked");
    expect(message()).toBe(NAV);
    expect(mem.sunnahOpens()).toBe(0);
    expect(mem.fetchCalls()).toEqual([]);
    expect(mem.logLines()).toEqual([`${T0} RESOURCES-NAV url=https://example.com/`]);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the Sunnah view still logs SUNNAH-NAV, not the Resources code", async () => {
    const { mem } = await shell();
    openSunnah();
    await waitSunnah("ready");
    act(() => void mem.sunnahNavigate("https://www.revamp.sg/resources"));
    await waitFor(() => expect(mem.logLines()).toEqual([`${T0} SUNNAH-NAV url=https://www.revamp.sg/resources`]));
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the surface exists only while the view is open, and moving between Sunnah and Resources keeps one surface", async () => {
    const { mem } = await shell();
    openResources();
    await waitState("ready");
    fireEvent.click(railButton("home"));
    await waitFor(() => expect(mem.sunnahSurface()).toBeNull());
    openResources();
    await waitState("ready");
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahSurface()!.url).toBe(SEED_SUNNAH);
    openResources();
    await waitState("ready");
    expect(mem.sunnahSurface()!.url).toBe(URL0);
    fireEvent.click(railButton("settings"));
    await waitFor(() => expect(mem.sunnahSurface()).toBeNull());
    expect(mem.sunnahOpens()).toBe(4);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: never created in the audience window, and the audience bridge has no way to make one", async () => {
    const { mem } = await shell();
    openResources();
    await waitState("ready");
    expect(Object.keys(mem.audience).filter((k) => /sunnah|resources|embed|capture|clipboard/i.test(k))).toEqual([]);
    const before = mem.platformCalls().length;
    const r = render(<AudienceApp bridge={mem.audience} />);
    await waitFor(() => expect(r.container.querySelector("[data-audience-screen]")).not.toBeNull());
    expect(mem.platformCalls().length).toBe(before);
    expect(r.container.querySelector("[data-resources-area]")).toBeNull();
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: when no selector matches, the full page is shown and no error is raised", async () => {
    const { mem } = await shell({ edit: (c) => (c.resourcesSite.hideSelectors = ["#matches-nothing"]) });
    openResources();
    await waitState("ready");
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(message()).toBeNull();
    expect(mem.logLines()).toEqual([]);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: with no network it says so with Retry and opens no surface; Retry then opens it", async () => {
    const { mem } = await shell({ pages: { [URL0]: { error: "offline" } } });
    openResources();
    await waitState("offline");
    expect(message()).toBe(OFFLINE);
    expect(retry()?.textContent).toBe("Retry");
    expect(mem.sunnahOpens()).toBe(0);
    expect(mem.logLines()).toEqual([`${T0} RESOURCES-OFFLINE url=${URL0}`]);
    mem.setPage(URL0, OK_PAGE);
    fireEvent.click(retry()!);
    await waitState("ready");
    expect(message()).toBeNull();
    expect(mem.sunnahOpens()).toBe(1);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: a check that times out shows RESOURCES-LOAD with Retry", async () => {
    const { mem } = await shell({ pages: { [URL0]: { error: "timeout" } } });
    openResources();
    await waitState("failed");
    expect(message()).toBe(FAILED);
    expect(retry()).not.toBeNull();
    expect(mem.logLines()).toEqual([`${T0} RESOURCES-LOAD url=${URL0}`]);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: a load still running after 20 seconds fails with RESOURCES-LOAD and removes the surface; Retry reloads it", async () => {
    expect(RESOURCES_LOAD_LIMIT_MS).toBe(20_000);
    const { mem } = await shell({ memory: { sunnahLoad: "stall" } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openResources();
    await advance(RESOURCES_LOAD_LIMIT_MS - 1);
    expect(state()).toBe("loading");
    await advance(1);
    expect(state()).toBe("failed");
    expect(message()).toBe(FAILED);
    expect(mem.sunnahSurface()).toBeNull();
    act(() => mem.setSunnahLoad("finish"));
    fireEvent.click(retry()!);
    await advance(0);
    expect(state()).toBe("ready");
    expect(mem.sunnahOpens()).toBe(2);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: a failure does not change presenting state", async () => {
    const { mem } = await shell({ seed: liveState("slides"), pages: { [URL0]: { error: "offline" } } });
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    openResources();
    await waitState("offline");
    mem.setPage(URL0, { error: "timeout" });
    fireEvent.click(retry()!);
    await waitState("failed");
    expect(mem.snapshot()).toEqual(before);
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: Send to screen starts the screenshot selection; nothing is sent before an area is confirmed", async () => {
    const capture: WindowCapture = { png: new Uint8Array([137, 80, 78, 71]), scale: 1, image: { width: 1024, height: 768 }, outer: { x: 0, y: 0 }, inner: { x: 0, y: 0, width: 1024, height: 768 } };
    const { mem } = await shell({ memory: { capture } });
    openResources();
    await waitState("ready");
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    const send = document.querySelector('[data-view="resources"] [data-send-to-screen] button') as HTMLButtonElement;
    expect(send.textContent).toBe("Send to screen");
    fireEvent.click(send);
    await waitFor(() => expect(document.querySelector("[data-shot-overlay]")).not.toBeNull());
    expect(mem.platformCalls()).toContain("captureWindow");
    // The surface is hidden under the overlay (US-039-AC1 analogue), and nothing was sent.
    expect(mem.platformCalls()).toContain("sunnahSetVisible:false");
    expect(mem.snapshot()).toEqual(before);
  });
});
