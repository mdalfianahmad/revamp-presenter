// @vitest-environment jsdom
// US-043 cached pages (AC1 to AC4, AC6), on the shipped host shell with the in-memory bridge.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { currentView, DOA_JSON, jsonPage, JSON_TYPE, openItem, pageNode, TEXT_ONLY_JSON } from "./helpers/pages-shell";
import { deferred, renderOfflineShell } from "./helpers/offline-shell";
import { parseRecord } from "../../src/offline/record";
import { extractPage } from "../../src/pages/extract";
import { jsonUrl } from "../../src/pages/url";

process.env.TZ = "UTC";

const URL_A = "https://www.example.test/doa";
const URL_B = "https://www.example.test/other";
const DOA = extractPage(DOA_JSON, "application/json")!;
const TEXT = extractPage(TEXT_ONLY_JSON, "application/json")!;
const SAVED_AT = "2026-12-01T08:30:00.000Z";
const FIXED_NOW = "2026-12-03T10:00:00.000Z";

const counter = () => document.querySelector("[data-slide-counter]")?.textContent;
const state = () => document.querySelector("[data-page-state]")?.getAttribute("data-page-state");
const savedLabel = () => document.querySelector("[data-saved-copy]")?.textContent ?? null;
const errorText = () => document.querySelector("[data-page-error]")?.textContent ?? null;
const titleText = () => document.querySelector(".page-view__title")?.textContent;

beforeEach(() => {
  // These tests have no IntersectionObserver: thumbnails draw at once, as in production without it.
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});
afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

const cachedDoa = { url: URL_A, page: DOA, found: "slides" as const, at: SAVED_AT };

describe("US-043-AC1 cached copy first", () => {
  test("US-043-AC1: opening a page node with a cached copy shows the cached copy at once, before the fresh fetch has answered", async () => {
    const hold = deferred<never>();
    const { mem } = await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [cachedDoa],
      pages: jsonPage(URL_A, DOA_JSON),
      override: () => ({ fetchPage: () => hold.promise }),
    });
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    expect(state()).toBe("slides");
    expect(document.querySelectorAll("[data-thumb]")).toHaveLength(9);
    // The fresh copy is being fetched in the background, and nothing is waiting on it.
    expect(document.querySelector(".page-view__loading")).toBeNull();
    expect(savedLabel()).toBeNull();
    expect(mem.cachePages()[URL_A]).toBeDefined();
  });

  test("US-043-AC1: the fresh copy is asked for in the background when the cached copy is shown", async () => {
    const asked: string[] = [];
    const hold = deferred<never>();
    await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [cachedDoa],
      override: () => ({
        fetchPage: (url) => {
          asked.push(url);
          return hold.promise;
        },
      }),
    });
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    await waitFor(() => expect(asked).toEqual([jsonUrl(URL_A)]));
  });
});

describe("US-043-AC2 a fresh copy replaces the cache, not the live content", () => {
  test("US-043-AC2: when the fresh copy differs, the cache is replaced and the host view updates", async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    const { mem } = await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [{ url: URL_A, page: TEXT, found: "text", at: SAVED_AT }],
      override: () => ({ fetchPage: () => hold.promise }),
    });
    openItem("Page a");
    await waitFor(() => expect(state()).toBe("text"));
    expect(counter()).toBeUndefined();
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: DOA_JSON });
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    expect(state()).toBe("slides");
    const stored = parseRecord(mem.cachePages()[URL_A], URL_A)!;
    expect(stored.page).toEqual(DOA);
    expect(stored.found).toBe("slides");
    expect(stored.fetchedAt).toBe(FIXED_NOW);
    expect(savedLabel()).toBeNull();
  });

  test("US-043-AC2: the live content does not change when the host view updates", async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    const { mem, published } = await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [cachedDoa],
      override: () => ({ fetchPage: () => hold.promise }),
    });
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    act(() => fireEvent.click(screen.getByRole("button", { name: "Next slide" })));
    act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));
    const live = mem.snapshot();
    expect(live).toMatchObject({ audience: "live", live: { kind: "slides", payload: { index: 1, images: DOA.images } } });
    const publishes = published.length;
    const mutations = mem.mutations.filter((m) => m === "publishPresenting").length;
    // The fresh copy is a text page: the host view changes, the live snapshot does not.
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: TEXT_ONLY_JSON });
    await waitFor(() => expect(state()).toBe("text"));
    expect(mem.snapshot()).toEqual(live);
    expect(published).toHaveLength(publishes);
    expect(mem.mutations.filter((m) => m === "publishPresenting")).toHaveLength(mutations);
    expect(parseRecord(mem.cachePages()[URL_A], URL_A)!.page).toEqual(TEXT);
  });

  test("US-043-AC2: a fresh copy that is the same leaves the cache and the view as they are", async () => {
    const { mem } = await renderOfflineShell({ items: [pageNode("a", URL_A)], cached: [cachedDoa], pages: jsonPage(URL_A, DOA_JSON) });
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    await waitFor(() => expect(mem.fetchCalls()).toEqual([jsonUrl(URL_A)]));
    await act(async () => void (await Promise.resolve()));
    expect(mem.mutations).not.toContain("cachePagePut");
    expect(parseRecord(mem.cachePages()[URL_A], URL_A)!.fetchedAt).toBe(SAVED_AT);
    expect(savedLabel()).toBeNull();
    expect(counter()).toBe("1 / 9");
  });
});

describe("US-043-AC3 a failed background fetch keeps the saved copy", () => {
  const failures: [string, Parameters<typeof jsonPage>[1] | { error: "offline" | "timeout" }, number | undefined][] = [
    ["offline", { error: "offline" }, undefined],
    ["a timeout", { error: "timeout" }, undefined],
    ["an HTTP 404", "gone", 404],
  ];
  for (const [name, answer, status] of failures) {
    test(`US-043-AC3: when the background fetch fails (${name}), the cached copy stays and the view shows "Saved copy from" the stored date`, async () => {
      const pages = typeof answer === "string" ? jsonPage(URL_A, answer, status) : { [jsonUrl(URL_A)]: answer };
      const { mem } = await renderOfflineShell({ items: [pageNode("a", URL_A)], cached: [cachedDoa], pages });
      const before = mem.cachePages();
      openItem("Page a");
      await waitFor(() => expect(savedLabel()).toBe("Saved copy from 1 Dec 2026, 08:30"));
      // The date is the stored fetch date, not the clock's now (2026-12-03T10:00).
      expect(counter()).toBe("1 / 9");
      expect(errorText()).toBeNull();
      expect(mem.cachePages()).toEqual(before);
      expect(mem.mutations).not.toContain("cachePagePut");
    });
  }

  test("US-043-AC3: a text page keeps its text and shows the same label", async () => {
    await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [{ url: URL_A, page: TEXT, found: "text", at: SAVED_AT }],
      pages: { [jsonUrl(URL_A)]: { error: "offline" } },
    });
    openItem("Page a");
    await waitFor(() => expect(savedLabel()).toBe("Saved copy from 1 Dec 2026, 08:30"));
    expect(state()).toBe("text");
    expect(document.querySelector("[data-text-view]")?.textContent ?? document.querySelector(".page-view")?.textContent).toContain("Qasidah fixture");
  });

  test("US-043-AC3: the failure is logged with its code", async () => {
    const { mem } = await renderOfflineShell({ items: [pageNode("a", URL_A)], cached: [cachedDoa], pages: { [jsonUrl(URL_A)]: { error: "offline" } } });
    openItem("Page a");
    await waitFor(() => expect(savedLabel()).not.toBeNull());
    expect(mem.logLines().some((l) => l.includes("PAGE-OFFLINE"))).toBe(true);
  });
});

describe("US-043-AC4 no cached copy", () => {
  test("US-043-AC4: opening a page with no cached copy fetches it, shows it and caches it", async () => {
    const { mem } = await renderOfflineShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, DOA_JSON) });
    expect(mem.cachePages()).toEqual({});
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    await waitFor(() => expect(mem.cachePages()[URL_A]).toBeDefined());
    const stored = parseRecord(mem.cachePages()[URL_A], URL_A)!;
    expect(stored.page).toEqual(DOA);
    expect(stored.found).toBe("slides");
    expect(stored.fetchedAt).toBe(FIXED_NOW);
    expect(savedLabel()).toBeNull();
  });

  test("US-043-AC4: with no cached copy and no network the view shows PAGE-OFFLINE and nothing is cached", async () => {
    const { mem } = await renderOfflineShell({ items: [pageNode("a", URL_A)], pages: { [jsonUrl(URL_A)]: { error: "offline" } } });
    openItem("Page a");
    await waitFor(() => expect(errorText()).toBe("This page needs internet and has not been saved for offline. Code PAGE-OFFLINE."));
    expect(mem.cachePages()).toEqual({});
    expect(savedLabel()).toBeNull();
  });

  test("US-043-AC4: a page that cannot be written to the cache is still shown", async () => {
    const { mem } = await renderOfflineShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, DOA_JSON) });
    mem.killNextCacheWrite();
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    await waitFor(() => expect(mem.cacheTemps()).toHaveLength(1));
    expect(mem.cachePages()).toEqual({});
    expect(errorText()).toBeNull();
  });
});

describe("US-043-AC6 keyed by URL", () => {
  test("US-043-AC6: changing a node's URL does not show the old URL's content", async () => {
    const { mem, store } = await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [cachedDoa],
      pages: { ...jsonPage(URL_B, TEXT_ONLY_JSON), [jsonUrl(URL_A)]: { error: "offline" } },
    });
    await act(async () => {
      await store().update((c) => {
        const found = JSON.stringify(c.resources).includes('"id":"a"');
        expect(found).toBe(true);
        const walk = (n: { id: string; url?: string; children?: unknown[] }): void => {
          if (n.id === "a") n.url = URL_B;
          (n.children as (typeof n)[] | undefined)?.forEach(walk);
        };
        walk(c.resources);
      });
    });
    openItem("Page a");
    await waitFor(() => expect(state()).toBe("text"));
    expect(document.body.textContent).toContain("Qasidah fixture");
    expect(counter()).toBeUndefined();
    // The old URL's copy is untouched, and the new URL got its own entry.
    expect(parseRecord(mem.cachePages()[URL_A], URL_A)!.page).toEqual(DOA);
    await waitFor(() => expect(parseRecord(mem.cachePages()[URL_B], URL_B)!.page).toEqual(TEXT));
    expect(titleText()).toBe("Page a");
    expect(currentView()).toBe("page");
  });

  test("US-043-AC6: the new URL with no copy and no network shows the error, never the old URL's copy", async () => {
    const { store } = await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [cachedDoa],
      pages: { [jsonUrl(URL_B)]: { error: "offline" } },
    });
    await act(async () => {
      await store().update((c) => {
        const walk = (n: { id: string; url?: string; children?: unknown[] }): void => {
          if (n.id === "a") n.url = URL_B;
          (n.children as (typeof n)[] | undefined)?.forEach(walk);
        };
        walk(c.resources);
      });
    });
    openItem("Page a");
    await waitFor(() => expect(errorText()).toContain("Code PAGE-OFFLINE."));
    expect(counter()).toBeUndefined();
    expect(savedLabel()).toBeNull();
  });
});
