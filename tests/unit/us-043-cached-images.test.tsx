// @vitest-environment jsdom
// US-043-AC5: slide images are served from the offline cache (host view), on the shipped shell.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DOA_JSON, jsonPage, openItem, pageNode } from "./helpers/pages-shell";
import { installBlobUrls, renderOfflineShell } from "./helpers/offline-shell";
import { extractPage, type ExtractedPage } from "../../src/pages/extract";
import { jsonUrl } from "../../src/pages/url";
import type { MemoryImage } from "../../src/platform/memory";

const URL_A = "https://www.example.test/doa";
const DOA = extractPage(DOA_JSON, "application/json")!;
const SAVED_AT = "2026-12-01T08:30:00.000Z";

/** Nine different small byte strings, one per slide. */
const bytesOf = (i: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, i, i + 1, i + 2, 0x0a, 0x0a]);
const imageTable = (urls: string[]): Record<string, MemoryImage> => Object.fromEntries(urls.map((u, i) => [u, { contentType: "image/png", bytes: bytesOf(i) }]));

let blobs: ReturnType<typeof installBlobUrls>;
beforeEach(() => {
  blobs = installBlobUrls();
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});
afterEach(() => blobs.restore());

const counter = () => document.querySelector("[data-slide-counter]")?.textContent;
const mainSrc = () => document.querySelector<HTMLImageElement>("[data-slide-stage] img")?.getAttribute("src") ?? null;
const thumbSrcs = () => Array.from(document.querySelectorAll("[data-thumb]")).map((t) => t.querySelector("img")?.getAttribute("src") ?? null);
const next = () => act(() => void fireEvent.click(screen.getByRole("button", { name: "Next slide" })));
/**
 * Synchronisation only (orchestrator ruling E2): wait until the view's "Send to screen" has
 * finished mounting. Its press handler is set in an effect; a click that lands after the commit
 * but before React runs that effect does nothing (seen under full-suite load). The rail Present
 * button is enabled by the same effect pass, so once it is enabled the press handler is set.
 */
const sendMounted = () => waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));

async function bytesAt(src: string): Promise<number[]> {
  return Array.from(new Uint8Array(await blobs.blobs.get(src)!.arrayBuffer()));
}

/** A shell whose cache holds the page and `cachedImages` of its images, with the network blocked. */
async function offlineWith(cachedImages: number[], page: ExtractedPage = DOA) {
  const shell = await renderOfflineShell({
    items: [pageNode("a", URL_A)],
    cached: [{ url: URL_A, page, found: "slides", at: SAVED_AT }],
    images: imageTable(page.images),
    pages: { [jsonUrl(URL_A)]: { error: "offline" } },
  });
  for (const i of cachedImages) await shell.mem.host.cacheImageFetch(page.images[i]);
  return shell;
}

describe("US-043-AC5 images from the cache", () => {
  test("US-043-AC5: with the network blocked and a prepared cache, all 9 slides of the fixture page display from the cache", async () => {
    const { mem } = await offlineWith([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    for (let i = 0; i < 9; i++) {
      expect(counter()).toBe(`${i + 1} / 9`);
      const src = mainSrc()!;
      expect(src.startsWith("blob:"), `slide ${i + 1} src ${src}`).toBe(true);
      expect(await bytesAt(src)).toEqual(Array.from(bytesOf(i)));
      expect(blobs.blobs.get(src)!.type).toBe("image/png");
      if (i < 8) next();
    }
    // The page itself could not be fetched: the saved copy and its date are shown.
    expect(document.querySelector("[data-saved-copy]")).not.toBeNull();
    expect(mem.logLines().some((l) => l.includes("SLIDE-IMG"))).toBe(false);
    expect(mem.imageFetchCalls()).toHaveLength(9); // only the preparation above, none while viewing
  });

  test("US-043-AC5: the thumbnails come from the cache too, and no slide asks the website for an image", async () => {
    await offlineWith([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    expect(thumbSrcs()).toHaveLength(9);
    expect(thumbSrcs().every((s) => s?.startsWith("blob:"))).toBe(true);
    const remote = Array.from(document.querySelectorAll("img")).filter((i) => i.getAttribute("src")?.startsWith("https://"));
    expect(remote).toEqual([]);
  });

  test("US-043-AC5: an image that is not in the cache keeps its own address; the others come from the cache", async () => {
    await offlineWith([0, 1, 2, 3, 5, 6, 7, 8]);
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    const srcs = thumbSrcs();
    expect(srcs[4]).toBe(DOA.images[4]);
    expect(srcs.filter((s) => s?.startsWith("blob:"))).toHaveLength(8);
    for (let i = 0; i < 4; i++) next();
    expect(mainSrc()).toBe(DOA.images[4]);
  });

  test("US-043-AC5: an image cached under another query string is served for the same picture (naming rule)", async () => {
    const base = "https://images.squarespace-cdn.com/content/v1/x/Slide1.PNG";
    const page: ExtractedPage = { title: "One", html: "", images: [`${base}?format=1500w`] };
    const { mem } = await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [{ url: URL_A, page, found: "slides", at: SAVED_AT }],
      images: { [`${base}?format=300w`]: { contentType: "image/jpeg", bytes: bytesOf(3) } },
      pages: { [jsonUrl(URL_A)]: { error: "offline" } },
    });
    await mem.host.cacheImageFetch(`${base}?format=300w`);
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 1"));
    expect(await bytesAt(mainSrc()!)).toEqual(Array.from(bytesOf(3)));
    expect(blobs.blobs.get(mainSrc()!)!.type).toBe("image/jpeg");
  });

  test("US-043-AC5: when the cache cannot be read, the slide keeps its own address", async () => {
    await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      cached: [{ url: URL_A, page: DOA, found: "slides", at: SAVED_AT }],
      pages: jsonPage(URL_A, DOA_JSON),
      override: () => ({
        cacheImageGet: () => Promise.reject(new Error("CACHE-IO: unreadable")),
      }),
    });
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    expect(mainSrc()).toBe(DOA.images[0]);
  });

  test("US-043-AC5: Send to screen still sends the page's own image addresses, not blob URLs", async () => {
    const { mem } = await offlineWith([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    await sendMounted();
    act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));
    expect(mem.snapshot()).toMatchObject({ live: { kind: "slides", payload: { images: DOA.images, index: 0 } } });
  });
});
