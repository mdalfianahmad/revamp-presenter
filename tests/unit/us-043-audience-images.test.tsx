// @vitest-environment jsdom
// US-043-AC5 on the AUDIENCE WINDOW (session 11): slide images that the offline cache holds reach
// the audience page inside the state the host sends, so with the network blocked and a prepared
// cache the audience page shows every slide; it still only renders the state it is given.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DOA_JSON, jsonPage, openItem, pageNode } from "./helpers/pages-shell";
import { installBlobUrls, renderOfflineShell } from "./helpers/offline-shell";
import { AudienceApp } from "../../src/audience/main";
import { extractPage } from "../../src/pages/extract";
import { jsonUrl } from "../../src/pages/url";
import { bytesToDataUrl } from "../../src/offline/images";
import { isLiveContent } from "../../src/presenting/validate";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { fillMessage } from "../../src/slides/strings";
import { userMessage } from "../../src/log/errors";
import { createMemoryBridge, type MemoryBridge, type MemoryImage } from "../../src/platform/memory";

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
/** Synchronisation only: "Send to screen" is wired once the rail Present button is enabled. */
const sendMounted = () => waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));
const send = () => act(() => void fireEvent.click(screen.getByRole("button", { name: PRESENTING_STRINGS.send })));
const liveNext = () => {
  const bar = document.querySelector("[data-control-bar]")!;
  const next = bar.querySelector<HTMLButtonElement>(`button[aria-label="${PRESENTING_STRINGS.bar.next}"]`)!;
  act(() => void fireEvent.click(next));
};

/** The audience page, mounted on the audience side of the same bridge (read-only). */
function audiencePage(mem: MemoryBridge) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const r = render(<AudienceApp bridge={mem.audience} />, { container: host });
  const img = () => r.container.querySelector<HTMLImageElement>('[data-audience-screen="live"] img');
  return { ...r, img, src: () => img()?.getAttribute("src") ?? null };
}

const decode = (dataUrl: string) => Array.from(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));

/** A shell whose cache holds the page and `cachedImages` of its images, with the network blocked. */
async function offlineWith(cachedImages: number[]) {
  const shell = await renderOfflineShell({
    items: [pageNode("a", URL_A)],
    cached: [{ url: URL_A, page: DOA, found: "slides", at: SAVED_AT }],
    images: imageTable(DOA.images),
    pages: { [jsonUrl(URL_A)]: { error: "offline" } },
  });
  for (const i of cachedImages) await shell.mem.host.cacheImageFetch(DOA.images[i]);
  // The website is gone: no image can be fetched any more.
  for (const u of DOA.images) shell.mem.setImage(u, { error: "offline" });
  return shell;
}

async function openAndSend(mem: MemoryBridge) {
  const audience = audiencePage(mem);
  openItem("Page a");
  await waitFor(() => expect(counter()).toBe("1 / 9"));
  await waitFor(() => expect(document.querySelector("[data-slide-stage] img")?.getAttribute("src")?.startsWith("blob:") ?? false).toBe(true));
  await sendMounted();
  send();
  await waitFor(() => expect(audience.img()).not.toBeNull());
  return audience;
}

describe("US-043-AC5 audience window: cached slide images", () => {
  test("US-043-AC5: audience window: with the network blocked and a prepared cache, the audience page shows all 9 slides from the cached bytes", async () => {
    const { mem } = await offlineWith([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const audience = await openAndSend(mem);
    for (let i = 0; i < 9; i++) {
      await waitFor(() => expect(decode(audience.src()!)).toEqual(Array.from(bytesOf(i))));
      expect(audience.src()!.startsWith("data:image/png;base64,"), `slide ${i + 1}`).toBe(true);
      if (i < 8) liveNext();
    }
    // Nothing on the audience page points at the website, and no slide placeholder is shown.
    const remote = Array.from(audience.container.querySelectorAll("img")).filter((im) => !im.getAttribute("src")?.startsWith("data:"));
    expect(remote).toEqual([]);
    expect(audience.container.querySelector("[data-slide-failed]")).toBeNull();
    // Only the preparation fetched images; showing them fetched nothing.
    expect(mem.imageFetchCalls()).toHaveLength(9);
  });

  test("US-043-AC5: audience window: the state the host sends carries the page's own image list plus the cached copies, and passes the presenting validator", async () => {
    const { mem } = await offlineWith([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    await openAndSend(mem);
    const live = (mem.snapshot() as { live: { kind: string; title: string; payload: { images: string[]; index: number; sources?: string[] } } }).live;
    expect(live.payload.images).toEqual(DOA.images);
    expect(live.payload.sources).toHaveLength(9);
    live.payload.sources!.forEach((s, i) => expect(decode(s), `slide ${i + 1}`).toEqual(Array.from(bytesOf(i))));
    expect(isLiveContent(live)).toBe(true);
  });

  test("US-043-AC5: audience window: the sent state alone is enough: on a separate read-only bridge with an empty cache the audience page shows the cached slide and changes nothing", async () => {
    const { mem } = await offlineWith([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    await openAndSend(mem);
    liveNext();
    liveNext();
    await waitFor(() => expect((mem.snapshot() as { live: { payload: { index: number } } }).live.payload.index).toBe(2));
    const sent = structuredClone(mem.snapshot());
    // A fresh bridge: no cache, no network, only the state as the audience window receives it.
    const other = createMemoryBridge(sent);
    const bridge = other.audience as unknown as Record<string, unknown>;
    expect(Object.keys(bridge).filter((k) => /cache|fetch|publish/i.test(k))).toEqual([]);
    const audience = audiencePage(other);
    await waitFor(() => expect(audience.src()).not.toBeNull());
    expect(decode(audience.src()!)).toEqual(Array.from(bytesOf(2)));
    for (const el of [audience.container, ...audience.container.querySelectorAll("*")]) fireEvent.click(el);
    expect(other.mutations).toEqual([]);
    expect(other.snapshot()).toEqual(sent);
  });

  test("US-043-AC5: audience window: partly cached: cached slides come from the cache, an uncached one keeps the website address", async () => {
    const { mem } = await offlineWith([0, 1, 2, 3, 5, 6, 7, 8]);
    const audience = await openAndSend(mem);
    for (let i = 0; i < 4; i++) liveNext();
    await waitFor(() => expect(audience.src()).toBe(DOA.images[4]));
    liveNext();
    await waitFor(() => expect(decode(audience.src()!)).toEqual(Array.from(bytesOf(5))));
  });

  test("US-043-AC5: audience window: with nothing cached and the network up, the audience shows the website image and the state is unchanged from before", async () => {
    const { mem } = await renderOfflineShell({
      items: [pageNode("a", URL_A)],
      pages: jsonPage(URL_A, DOA_JSON),
      images: imageTable(DOA.images),
    });
    const audience = audiencePage(mem);
    openItem("Page a");
    await waitFor(() => expect(counter()).toBe("1 / 9"));
    await sendMounted();
    send();
    await waitFor(() => expect(audience.src()).toBe(DOA.images[0]));
    const live = (mem.snapshot() as { live: { payload: Record<string, unknown> } }).live;
    expect(live.payload).toEqual({ images: DOA.images, index: 0 });
  });

  test("US-043-AC5: audience window: a slide image neither cached nor reachable shows the slide placeholder, not a broken image", async () => {
    const { mem } = await offlineWith([0, 1, 2, 3, 5, 6, 7, 8]);
    const audience = await openAndSend(mem);
    for (let i = 0; i < 4; i++) liveNext();
    await waitFor(() => expect(audience.src()).toBe(DOA.images[4]));
    act(() => void fireEvent.error(audience.img()!));
    const placeholder = audience.container.querySelector("[data-slide-failed]");
    expect(placeholder?.textContent).toBe(fillMessage(userMessage("SLIDE-IMG"), { n: 5 }));
    expect(audience.container.querySelector('[data-audience-screen="live"] img')).toBeNull();
    // The next slide is shown again.
    liveNext();
    await waitFor(() => expect(decode(audience.src()!)).toEqual(Array.from(bytesOf(5))));
    expect(audience.container.querySelector("[data-slide-failed]")).toBeNull();
  });
});

describe("US-043-AC5 audience window: the payload's cached copies", () => {
  const live = (payload: Record<string, unknown>) => ({ kind: "slides", title: "T", payload });
  const A = "https://images.example.test/a.png";
  const B = "https://images.example.test/b.png";
  const DATA = "data:image/png;base64,iVBORw0KGgo=";

  test("US-043-AC5: audience window: cached copies that are data images or the image's own address are accepted", () => {
    expect(isLiveContent(live({ images: [A, B], index: 0, sources: [DATA, B] }))).toBe(true);
    expect(isLiveContent(live({ images: [A, B], index: 1 }))).toBe(true);
  });

  test("US-043-AC5: audience window: malformed cached copies are refused, so the audience never draws them", () => {
    for (const sources of [[DATA], [DATA, B, B], [DATA, 3], "x", [DATA, "https://elsewhere.test/b.png"], [DATA, "javascript:alert(1)"], [DATA, "data:text/html;base64,PGI+"]]) {
      expect(isLiveContent(live({ images: [A, B], index: 0, sources })), JSON.stringify(sources)).toBe(false);
    }
  });

  test("US-043-AC5: audience window: cached bytes become a data URL byte for byte", () => {
    for (let n = 0; n < 70; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 0xff);
      const url = bytesToDataUrl("image/webp", bytes);
      expect(url).toBe(`data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`);
    }
    expect(bytesToDataUrl("image/JPEG; charset=binary", new Uint8Array([1, 2]))).toBe("data:image/jpeg;base64,AQI=");
    expect(bytesToDataUrl("text/html", new Uint8Array([1]))).toBeNull();
  });
});
