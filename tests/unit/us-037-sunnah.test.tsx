// @vitest-environment jsdom
// US-037 embedded sunnah.com on the shipped host shell. The native surface is modelled by the
// in-memory bridge (`src/platform/memory.ts`), which mirrors `src-tauri/src/sunnah.rs`; the real
// child webview is exercised in `src-tauri/tests/us_037_sunnah_surface.rs`.
import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "@testing-library/react";
import { AudienceApp } from "../../src/audience/main";
import { buildInjectScript } from "../../src/sunnah/stylesheet";
import { act, CHALLENGE, fireEvent, openSunnah, railButton, renderSunnahShell, SEED_SUNNAH, sunnahMessage, waitFor, waitSunnah } from "./helpers/sunnah-shell";

const scriptFor = (selectors: string[]) => buildInjectScript(selectors);
const AREA = { x: 92, y: 120, width: 1100, height: 600 };

afterEach(() => vi.restoreAllMocks());

/** The view area reports a real size (jsdom lays nothing out). */
function stubArea(rect = AREA) {
  const real = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.hasAttribute("data-sunnah-area")) return { ...rect, left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height, toJSON: () => rect } as DOMRect;
    return real.call(this);
  });
}

describe("US-037 embedded sunnah.com", () => {
  test("US-037-AC1: the Sunnah view loads the seeded sunnah.url in one surface inside the host window, over the view area", async () => {
    stubArea();
    const { mem } = await renderSunnahShell();
    expect(mem.sunnahSurface()).toBeNull();
    openSunnah();
    await waitSunnah("ready");
    const surface = mem.sunnahSurface()!;
    expect(surface.window).toBe("host");
    expect(surface.url).toBe(SEED_SUNNAH);
    expect(surface.bounds).toEqual(AREA);
    expect(surface.visible).toBe(true);
    expect(mem.sunnahOpens()).toBe(1);
  });

  test("US-037-AC1: the URL comes from config sunnah.url, not from code", async () => {
    const url = "https://sunnah.com/bukhari:1";
    const { mem } = await renderSunnahShell({ edit: (c) => (c.sunnah.url = url), pages: { [url]: CHALLENGE } });
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahSurface()!.url).toBe(url);
  });

  test("US-037-AC1: the surface stays hidden until its first page load finishes, then shows", async () => {
    const { mem } = await renderSunnahShell({ memory: { sunnahLoad: "stall" } });
    openSunnah();
    await waitSunnah("loading");
    await waitFor(() => expect(mem.sunnahSurface()).not.toBeNull());
    expect(mem.sunnahSurface()!.visible).toBe(false);
    act(() => void mem.sunnahFinishLoad());
    await waitSunnah("ready");
    expect(mem.sunnahSurface()!.visible).toBe(true);
  });

  test("US-037-AC1: the surface follows the view area when it is resized", async () => {
    stubArea();
    const { mem } = await renderSunnahShell();
    openSunnah();
    await waitSunnah("ready");
    vi.restoreAllMocks();
    stubArea({ x: 92, y: 120, width: 900, height: 500 });
    act(() => void window.dispatchEvent(new Event("resize")));
    await waitFor(() => expect(mem.sunnahSurface()!.bounds).toEqual({ x: 92, y: 120, width: 900, height: 500 }));
  });

  test("US-037-AC2: the surface is given the script built from config sunnah.hideSelectors, and it runs after each page load", async () => {
    const selectors = ["#footer", `a[href="/about"]`];
    const { mem } = await renderSunnahShell({ edit: (c) => (c.sunnah.hideSelectors = selectors) });
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahSurface()!.script).toBe(scriptFor(selectors));
    act(() => void mem.sunnahNavigate("https://sunnah.com/bukhari"));
    act(() => void mem.sunnahNavigate("https://sunnah.com/bukhari:1"));
    await waitFor(() => expect(mem.sunnahLoads()).toHaveLength(3));
    expect(mem.sunnahLoads()).toEqual([
      { url: SEED_SUNNAH, script: scriptFor(selectors) },
      { url: "https://sunnah.com/bukhari", script: scriptFor(selectors) },
      { url: "https://sunnah.com/bukhari:1", script: scriptFor(selectors) },
    ]);
  });

  test("US-037-AC3: changing sunnah.hideSelectors in config changes what is hidden at the next page load, with no rebuild", async () => {
    const { mem, store } = await renderSunnahShell({ edit: (c) => (c.sunnah.hideSelectors = ["#footer"]) });
    openSunnah();
    await waitSunnah("ready");
    await act(async () => {
      await store().update((draft) => {
        draft.sunnah.hideSelectors = ["#sidePanel", ".crumbs"];
      });
    });
    await waitFor(() => expect(mem.sunnahSurface()!.script).toBe(scriptFor(["#sidePanel", ".crumbs"])));
    // The page already shown keeps what it had; the next load gets the new stylesheet.
    expect(mem.sunnahLoads()).toEqual([{ url: SEED_SUNNAH, script: scriptFor(["#footer"]) }]);
    act(() => void mem.sunnahNavigate("https://sunnah.com/muslim"));
    await waitFor(() => expect(mem.sunnahLoads()).toHaveLength(2));
    expect(mem.sunnahLoads()[1]).toEqual({ url: "https://sunnah.com/muslim", script: scriptFor(["#sidePanel", ".crumbs"]) });
    expect(mem.sunnahOpens()).toBe(1);
  });

  test("US-037-AC3: reopening the view after a config change uses the new selectors", async () => {
    const { mem, store } = await renderSunnahShell();
    await act(async () => {
      await store().update((draft) => {
        draft.sunnah.hideSelectors = ["#banner"];
      });
    });
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahLoads()).toEqual([{ url: SEED_SUNNAH, script: scriptFor(["#banner"]) }]);
  });

  test("US-037-AC4: navigation to a host not in sunnah.allowedHosts is blocked and logged with SUNNAH-NAV", async () => {
    const { mem } = await renderSunnahShell();
    openSunnah();
    await waitSunnah("ready");
    let went = true;
    act(() => void (went = mem.sunnahNavigate("https://example.com/ads")));
    expect(went).toBe(false);
    expect(mem.sunnahSurface()!.url).toBe(SEED_SUNNAH);
    expect(mem.sunnahBlocked()).toEqual(["https://example.com/ads"]);
    await waitFor(() => expect(mem.logLines()).toEqual(["2026-12-03T10:00:00.000Z SUNNAH-NAV url=https://example.com/ads"]));
    // A blocked navigation is not a failure of the view.
    expect(sunnahMessage()).toBeNull();
    expect(mem.sunnahSurface()!.visible).toBe(true);
  });

  test("US-037-AC4: the allowed hosts come from config: an added host is let through", async () => {
    const { mem } = await renderSunnahShell({ edit: (c) => (c.sunnah.allowedHosts = ["sunnah.com", "example.org"]) });
    openSunnah();
    await waitSunnah("ready");
    let went = false;
    act(() => void (went = mem.sunnahNavigate("https://example.org/page")));
    expect(went).toBe(true);
    expect(mem.sunnahSurface()!.url).toBe("https://example.org/page");
    expect(mem.logLines()).toEqual([]);
  });

  test("US-037-AC4: a sunnah.url whose host is not allowed is never opened; the view shows and logs SUNNAH-NAV", async () => {
    const { mem } = await renderSunnahShell({ edit: (c) => (c.sunnah.url = "https://example.com/") });
    openSunnah();
    await waitSunnah("blocked");
    expect(sunnahMessage()).toBe("This address is not allowed in hadith search. Code SUNNAH-NAV.");
    expect(mem.sunnahOpens()).toBe(0);
    expect(mem.sunnahSurface()).toBeNull();
    expect(mem.fetchCalls()).toEqual([]);
    expect(mem.logLines()).toEqual(["2026-12-03T10:00:00.000Z SUNNAH-NAV url=https://example.com/"]);
  });

  test("US-037-AC5: the surface exists only while the Sunnah view is open", async () => {
    const { mem } = await renderSunnahShell();
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahSurface()).not.toBeNull();
    fireEvent.click(railButton("home"));
    await waitFor(() => expect(mem.sunnahSurface()).toBeNull());
    fireEvent.click(railButton("quran"));
    fireEvent.click(railButton("settings"));
    expect(mem.sunnahSurface()).toBeNull();
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahSurface()).not.toBeNull();
    fireEvent.click(railButton("settings"));
    await waitFor(() => expect(mem.sunnahSurface()).toBeNull());
    expect(mem.sunnahOpens()).toBe(2);
    expect(mem.platformCalls().filter((c) => c === "sunnahClose").length).toBeGreaterThanOrEqual(2);
  });

  test("US-037-AC5: opening Sunnah twice in a row still leaves one surface", async () => {
    const { mem } = await renderSunnahShell();
    openSunnah();
    await waitSunnah("ready");
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahSurface()).not.toBeNull();
    expect(mem.sunnahSurface()!.window).toBe("host");
  });

  test("US-037-AC5: the surface is never created in the audience window: the audience bridge has no way to make one", async () => {
    const { mem } = await renderSunnahShell();
    openSunnah();
    await waitSunnah("ready");
    expect(Object.keys(mem.audience).filter((k) => /sunnah|capture|clipboard/i.test(k))).toEqual([]);
    const before = mem.platformCalls().length;
    const r = render(<AudienceApp bridge={mem.audience} />);
    await waitFor(() => expect(r.container.querySelector("[data-audience-screen]")).not.toBeNull());
    expect(mem.platformCalls().length).toBe(before);
    expect(mem.sunnahSurface()!.window).toBe("host");
    expect(r.container.querySelector("[data-sunnah-area]")).toBeNull();
  });

  test("US-037-AC6: when no selector matches, the full site is shown and no error is raised", async () => {
    const { mem } = await renderSunnahShell({ edit: (c) => (c.sunnah.hideSelectors = ["#matches-nothing-1", ".matches-nothing-2"]) });
    openSunnah();
    await waitSunnah("ready");
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(sunnahMessage()).toBeNull();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(mem.logLines()).toEqual([]);
  });
});
