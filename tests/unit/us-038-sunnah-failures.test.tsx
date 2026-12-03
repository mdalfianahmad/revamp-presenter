// @vitest-environment jsdom
// US-038 Sunnah offline and failures, on the shipped host shell with the in-memory bridge. The
// view asks `fetchPage` for sunnah.url first (any HTTP answer, the Cloudflare 403 included, means
// the site is reachable), then opens the surface hidden; a page load that has not finished 20 s
// after it started is a failed load. The 20 s limit lives in `src/sunnah/limits.ts`.
import { afterEach, describe, expect, test, vi } from "vitest";
import { SUNNAH_LOAD_LIMIT_MS } from "../../src/sunnah/limits";
import { liveState } from "./helpers/presenting";
import { act, CHALLENGE, fireEvent, openSunnah, renderSunnahShell, SEED_SUNNAH, sunnahMessage, sunnahState, waitFor, waitSunnah } from "./helpers/sunnah-shell";

const OFFLINE = "Hadith search needs internet. Code SUNNAH-OFFLINE.";
const FAILED = "sunnah.com did not load. Code SUNNAH-LOAD.";
const T0 = "2026-12-03T10:00:00.000Z";

const retryButton = () => document.querySelector("[data-sunnah-retry]") as HTMLButtonElement | null;

/** Run pending promise callbacks and advance the faked timers by `ms`. */
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("US-038 Sunnah offline and failures", () => {
  test("US-038-AC1: with no network the view says hadith search needs internet, with Retry, and opens no surface", async () => {
    const { mem } = await renderSunnahShell({ pages: { [SEED_SUNNAH]: { error: "offline" } } });
    openSunnah();
    await waitSunnah("offline");
    expect(sunnahMessage()).toBe(OFFLINE);
    expect(retryButton()?.textContent).toBe("Retry");
    // Instead of a blank or a browser error page: no surface was created at all.
    expect(mem.sunnahOpens()).toBe(0);
    expect(mem.sunnahSurface()).toBeNull();
    expect(mem.fetchCalls()).toEqual([SEED_SUNNAH]);
    expect(mem.logLines()).toEqual([`${T0} SUNNAH-OFFLINE url=${SEED_SUNNAH}`]);
  });

  test("US-038-AC1: any answer from the site, including a Cloudflare 403 challenge, is not offline", async () => {
    const { mem } = await renderSunnahShell({ pages: { [SEED_SUNNAH]: CHALLENGE } });
    openSunnah();
    await waitSunnah("ready");
    expect(sunnahMessage()).toBeNull();
    expect(retryButton()).toBeNull();
    expect(mem.logLines()).toEqual([]);
  });

  test("US-038-AC2: a check that times out shows sunnah.com did not load, with Retry, and opens no surface", async () => {
    const { mem } = await renderSunnahShell({ pages: { [SEED_SUNNAH]: { error: "timeout" } } });
    openSunnah();
    await waitSunnah("failed");
    expect(sunnahMessage()).toBe(FAILED);
    expect(retryButton()?.textContent).toBe("Retry");
    expect(mem.sunnahOpens()).toBe(0);
    expect(mem.logLines()).toEqual([`${T0} SUNNAH-LOAD url=${SEED_SUNNAH}`]);
  });

  test("US-038-AC2: the limit is 20 seconds", () => {
    expect(SUNNAH_LOAD_LIMIT_MS).toBe(20_000);
  });

  test("US-038-AC2: a first load still running after 20 seconds shows SUNNAH-LOAD and removes the surface; 1 ms earlier it is still loading", async () => {
    const { mem } = await renderSunnahShell({ memory: { sunnahLoad: "stall" } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openSunnah();
    await advance(0);
    expect(mem.sunnahSurface()).not.toBeNull();
    await advance(SUNNAH_LOAD_LIMIT_MS - 1);
    expect(sunnahState()).toBe("loading");
    expect(sunnahMessage()).toBeNull();
    await advance(1);
    expect(sunnahState()).toBe("failed");
    expect(sunnahMessage()).toBe(FAILED);
    expect(retryButton()).not.toBeNull();
    expect(mem.sunnahSurface()).toBeNull();
    expect(mem.logLines()).toEqual([`${T0} SUNNAH-LOAD url=${SEED_SUNNAH}`]);
    // A load that ends after the failure changes nothing.
    act(() => void mem.sunnahFinishLoad());
    await advance(0);
    expect(sunnahState()).toBe("failed");
  });

  test("US-038-AC2: a later page load that stalls for 20 seconds fails the same way", async () => {
    const { mem } = await renderSunnahShell();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openSunnah();
    await advance(0);
    expect(sunnahState()).toBe("ready");
    act(() => mem.setSunnahLoad("stall"));
    act(() => void mem.sunnahNavigate("https://sunnah.com/bukhari"));
    await advance(SUNNAH_LOAD_LIMIT_MS - 1);
    expect(sunnahMessage()).toBeNull();
    await advance(1);
    expect(sunnahMessage()).toBe(FAILED);
    expect(mem.logLines()).toEqual([`${T0} SUNNAH-LOAD url=https://sunnah.com/bukhari`]);
  });

  test("US-038-AC2: loads that finish inside the limit never show a failure, however long the view stays open", async () => {
    const { mem } = await renderSunnahShell({ memory: { sunnahLoad: "stall" } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openSunnah();
    await advance(SUNNAH_LOAD_LIMIT_MS - 1000);
    act(() => void mem.sunnahFinishLoad());
    await advance(0);
    expect(sunnahState()).toBe("ready");
    act(() => void mem.sunnahNavigate("https://sunnah.com/muslim"));
    await advance(SUNNAH_LOAD_LIMIT_MS - 1000);
    act(() => void mem.sunnahFinishLoad());
    await advance(SUNNAH_LOAD_LIMIT_MS * 5);
    expect(sunnahMessage()).toBeNull();
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(mem.logLines()).toEqual([]);
  });

  test("US-038-AC2: leaving the view while a load runs leaves no timer behind", async () => {
    const { mem } = await renderSunnahShell({ memory: { sunnahLoad: "stall" } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openSunnah();
    await advance(0);
    fireEvent.click(document.querySelector('[data-rail="home"]') as HTMLButtonElement);
    await advance(SUNNAH_LOAD_LIMIT_MS * 2);
    expect(mem.logLines()).toEqual([]);
    expect(mem.sunnahSurface()).toBeNull();
  });

  test("US-038-AC3: Retry after offline checks again, opens the surface and removes the message", async () => {
    const { mem } = await renderSunnahShell({ pages: { [SEED_SUNNAH]: { error: "offline" } } });
    openSunnah();
    await waitSunnah("offline");
    mem.setPage(SEED_SUNNAH, CHALLENGE);
    fireEvent.click(retryButton()!);
    await waitSunnah("ready");
    expect(sunnahMessage()).toBeNull();
    expect(retryButton()).toBeNull();
    expect(mem.fetchCalls()).toEqual([SEED_SUNNAH, SEED_SUNNAH]);
    expect(mem.sunnahOpens()).toBe(1);
    expect(mem.sunnahSurface()!.visible).toBe(true);
  });

  test("US-038-AC3: Retry after a stalled load reloads the surface (one surface), and success removes the message", async () => {
    const { mem } = await renderSunnahShell({ memory: { sunnahLoad: "stall" } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openSunnah();
    await advance(SUNNAH_LOAD_LIMIT_MS);
    expect(sunnahMessage()).toBe(FAILED);
    act(() => mem.setSunnahLoad("finish"));
    fireEvent.click(retryButton()!);
    await advance(0);
    expect(sunnahState()).toBe("ready");
    expect(sunnahMessage()).toBeNull();
    expect(mem.sunnahOpens()).toBe(2);
    expect(mem.sunnahSurface()!.url).toBe(SEED_SUNNAH);
    expect(mem.sunnahSurface()!.visible).toBe(true);
  });

  test("US-038-AC3: Retry while still offline keeps the message and logs once more", async () => {
    const { mem } = await renderSunnahShell({ pages: { [SEED_SUNNAH]: { error: "offline" } } });
    openSunnah();
    await waitSunnah("offline");
    fireEvent.click(retryButton()!);
    await waitFor(() => expect(mem.logLines()).toHaveLength(2));
    expect(sunnahState()).toBe("offline");
    expect(sunnahMessage()).toBe(OFFLINE);
    expect(mem.sunnahOpens()).toBe(0);
  });

  test("US-038-AC4: a Sunnah failure does not change presenting state", async () => {
    const seed = liveState("slides");
    const { mem } = await renderSunnahShell({ seed, pages: { [SEED_SUNNAH]: { error: "offline" } } });
    // The host publishes its state once at start (the configured idle screen added).
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    const mutations = mem.mutations.length;
    openSunnah();
    await waitSunnah("offline");
    fireEvent.click(retryButton()!);
    await waitFor(() => expect(mem.logLines()).toHaveLength(2));
    mem.setPage(SEED_SUNNAH, { error: "timeout" });
    fireEvent.click(retryButton()!);
    await waitSunnah("failed");
    expect(mem.snapshot()).toEqual(before);
    expect(mem.mutations.slice(mutations).filter((m) => /present/i.test(m))).toEqual([]);
  });

  test("US-038-AC4: a load that times out does not change presenting state", async () => {
    const { mem } = await renderSunnahShell({ seed: liveState("text"), memory: { sunnahLoad: "stall" } });
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    expect(before).toMatchObject({ audience: "live", live: { kind: "text" } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openSunnah();
    await advance(SUNNAH_LOAD_LIMIT_MS);
    expect(sunnahMessage()).toBe(FAILED);
    expect(mem.snapshot()).toEqual(before);
  });
});
