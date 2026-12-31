// @vitest-environment jsdom
// US-042 the "Prepare for offline" Settings card on the shipped shell (AC2, AC4, AC5, AC6, AC7, AC8 as the person sees them).
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { DOA_JSON, jsonPage, JSON_TYPE, pageNode, TEXT_ONLY_JSON } from "./helpers/pages-shell";
import { deferred, renderOfflineShell } from "./helpers/offline-shell";
import { prepareControllerFor } from "../../src/offline/controller";
import { formatSize, formatStamp } from "../../src/offline/format";
import { extractPage } from "../../src/pages/extract";
import { jsonUrl } from "../../src/pages/url";
import { FIXED_CLOCK } from "./helpers/render-shell";
import { createMemoryBridge } from "../../src/platform/memory";
import { openTabId } from "./helpers/tabs";

process.env.TZ = "UTC";

const A = "https://www.example.test/a";
const B = "https://www.example.test/b";
const DOA = extractPage(DOA_JSON, "application/json")!;
const png = (i: number) => ({ contentType: "image/png", bytes: new Uint8Array([0x89, 0x50, i, i + 1]) });
const allImages = Object.fromEntries(DOA.images.map((u, i) => [u, png(i)]));

const card = () => document.querySelector<HTMLElement>('[data-card="offline"]')!;
const prepareButton = () => card().querySelector<HTMLButtonElement>("[data-offline-prepare]")!;
const cancelButton = () => card().querySelector<HTMLButtonElement>("[data-offline-cancel]");
const progressText = () => card().querySelector("[data-offline-progress]")?.textContent ?? null;
const lastText = () => card().querySelector("[data-offline-last]")?.textContent ?? null;
const summary = () => card().querySelector<HTMLElement>("[data-offline-summary]");
const itemRows = (status: string) => Array.from(card().querySelectorAll(`[data-item-status="${status}"]`));

async function openSettings() {
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  openTabId("website");
  await waitFor(() => expect(document.querySelector('[data-card="offline"]')).not.toBeNull());
}

describe("US-042-AC5 Last prepared", () => {
  test('US-042-AC5: a card that has never prepared says so', async () => {
    await renderOfflineShell({ isolate: true, items: [pageNode("a", A)] });
    await openSettings();
    expect(lastText()).toBe("Not prepared yet");
  });

  test('US-042-AC5: the card shows "Last prepared: date and time, n pages, n images, size" from the stored record, not from the clock', async () => {
    // The memory bridge's clock stamps the record 20 Nov; the shell's clock says 3 Dec.
    const mem = createMemoryBridge(null, { clock: { now: () => new Date("2026-11-20T07:05:00.000Z") } });
    await mem.host.cacheStatePut(JSON.stringify({ pages: 2, images: 9, bytes: 1536 }));
    const { renderOfflineShellOn } = await import("./helpers/offline-shell");
    await renderOfflineShellOn(mem, { isolate: true, items: [pageNode("a", A)] });
    await openSettings();
    expect(lastText()).toBe("Last prepared: 20 Nov 2026, 07:05, 2 pages, 9 images, 1.5 KB");
  });

  test("US-042-AC5: one page and one image read in the singular", async () => {
    const mem = createMemoryBridge(null, { clock: FIXED_CLOCK });
    await mem.host.cacheStatePut(JSON.stringify({ pages: 1, images: 1, bytes: 512 }));
    const { renderOfflineShellOn } = await import("./helpers/offline-shell");
    await renderOfflineShellOn(mem, {});
    await openSettings();
    expect(lastText()).toBe("Last prepared: 3 Dec 2026, 10:00, 1 page, 1 image, 512 B");
  });

  test("US-042-AC5: a finished run updates the line with the date and time of the run and what the cache holds", async () => {
    await renderOfflineShell({ isolate: true, items: [pageNode("a", A)], pages: jsonPage(A, DOA_JSON), images: allImages });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(summary()).not.toBeNull());
    await waitFor(() => expect(lastText()).toMatch(/^Last prepared: 3 Dec 2026, 10:00, 1 page, 9 images, \d/));
  });

  test("US-042-AC5: sizes and dates are formatted from the stored values", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(1023)).toBe("1023 B");
    expect(formatSize(1024)).toBe("1.0 KB");
    expect(formatSize(1536)).toBe("1.5 KB");
    expect(formatSize(3.2 * 1024 * 1024)).toBe("3.2 MB");
    expect(formatSize(5 * 1024 ** 3)).toBe("5.0 GB");
    expect(formatSize(-4)).toBe("0 B");
    expect(formatStamp("2026-01-09T08:05:00.000Z")).toBe("9 Jan 2026, 08:05");
    expect(formatStamp("not a date")).toBe("not a date");
  });
});

describe("US-042-AC2 progress and Cancel in the card", () => {
  test('US-042-AC2: while running the card shows "n of total" and the name of the item in progress, and a Cancel button', async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    await renderOfflineShell({
      isolate: true,
      items: [pageNode("a", A), pageNode("b", B)],
      pages: { ...jsonPage(A, DOA_JSON), ...jsonPage(B, TEXT_ONLY_JSON) },
      override: (host) => ({ fetchPage: (url) => (url === jsonUrl(A) ? hold.promise : host.fetchPage(url)) }),
    });
    await openSettings();
    expect(cancelButton()).toBeNull();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(progressText()).toBe("1 of 2 · Page a"));
    expect(cancelButton()).not.toBeNull();
    expect(cancelButton()!.textContent).toBe("Cancel");
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: DOA_JSON });
    await waitFor(() => expect(summary()).not.toBeNull());
    expect(progressText()).toBeNull();
    expect(cancelButton()).toBeNull();
  });

  test("US-042-AC2: Cancel stops after the current item and the summary says it stopped early", async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    const { mem } = await renderOfflineShell({
      isolate: true,
      items: [pageNode("a", A), pageNode("b", B)],
      pages: { ...jsonPage(A, DOA_JSON), ...jsonPage(B, TEXT_ONLY_JSON) },
      images: allImages,
      override: (host) => ({ fetchPage: (url) => (url === jsonUrl(A) ? hold.promise : host.fetchPage(url)) }),
    });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(cancelButton()).not.toBeNull());
    fireEvent.click(cancelButton()!);
    await waitFor(() => expect(card().querySelector("[data-offline-cancelling]")).not.toBeNull());
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: DOA_JSON });
    await waitFor(() => expect(summary()).not.toBeNull());
    expect(summary()!.textContent).toContain("Stopped before the end.");
    expect(itemRows("saved")).toHaveLength(1);
    expect(mem.imageFetchCalls()).toEqual([]);
    expect(Object.keys(mem.cachePages())).toEqual([A]);
  });
});

describe("US-042-AC4 the summary in the card", () => {
  test("US-042-AC4: the summary lists saved items and failed items with the URL and error code for each failure", async () => {
    await renderOfflineShell({
      isolate: true,
      items: [pageNode("a", A), pageNode("b", B)],
      pages: { ...jsonPage(A, DOA_JSON), ...jsonPage(B, "gone", 404) },
      images: { ...allImages, [DOA.images[2]]: { error: "timeout" } },
    });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(summary()).not.toBeNull());
    expect(itemRows("saved")).toHaveLength(1 + 8);
    const failed = itemRows("failed").map((r) => [r.querySelector("[data-item-name]")?.textContent, r.querySelector("[data-item-url]")?.textContent, r.querySelector("[data-item-code]")?.textContent]);
    expect(failed).toEqual([
      ["Page a, slide 3", DOA.images[2], "PAGE-FETCH-TIMEOUT"],
      ["Page b", B, "PAGE-404"],
    ]);
    expect(summary()!.textContent).toContain("Saved (9)");
    expect(summary()!.textContent).toContain("Failed (2)");
  });

  test("US-042-AC8: running with no network shows every page failed with PAGE-OFFLINE", async () => {
    const { mem } = await renderOfflineShell({ isolate: true, items: [pageNode("a", A), pageNode("b", B)] });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(summary()).not.toBeNull());
    expect(itemRows("failed").map((r) => r.querySelector("[data-item-code]")?.textContent)).toEqual(["PAGE-OFFLINE", "PAGE-OFFLINE"]);
    expect(itemRows("saved")).toHaveLength(0);
    expect(summary()!.textContent).toContain("Nothing was saved.");
    expect(lastText()).toBe("Not prepared yet");
    expect(mem.cachePages()).toEqual({});
  });
});

describe("US-042-AC6 a link edited during the run, in the card", () => {
  test('US-042-AC6: the edited item is marked "not saved" in the summary', async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    const { store, mem } = await renderOfflineShell({
      isolate: true,
      items: [pageNode("a", A), pageNode("b", B)],
      pages: { ...jsonPage(A, TEXT_ONLY_JSON), ...jsonPage(B, TEXT_ONLY_JSON) },
      override: (host) => ({ fetchPage: (url) => (url === jsonUrl(A) ? hold.promise : host.fetchPage(url)) }),
    });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(progressText()).toBe("1 of 2 · Page a"));
    await act(async () => {
      await store().update((c) => {
        const walk = (n: { id: string; url?: string; children?: unknown[] }): void => {
          if (n.id === "a") n.url = "https://www.example.test/a-edited";
          (n.children as (typeof n)[] | undefined)?.forEach(walk);
        };
        walk(c.resources);
      });
    });
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: TEXT_ONLY_JSON });
    await waitFor(() => expect(summary()).not.toBeNull());
    const notSaved = itemRows("not-saved");
    expect(notSaved).toHaveLength(1);
    expect(notSaved[0].textContent).toContain("Page a");
    expect(notSaved[0].textContent).toContain("not saved");
    expect(summary()!.textContent).toContain("Not saved (1)");
    expect(Object.keys(mem.cachePages())).toEqual([B]);
  });
});

describe("US-042-AC7 one run at a time", () => {
  test("US-042-AC7: pressing the button while a run is in progress does not start a second run", async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    const asked: string[] = [];
    const { mem, bridge } = await renderOfflineShell({
      isolate: true,
      items: [pageNode("a", A)],
      pages: jsonPage(A, TEXT_ONLY_JSON),
      override: (host) => ({
        fetchPage: (url) => {
          asked.push(url);
          return url === jsonUrl(A) ? hold.promise : host.fetchPage(url);
        },
      }),
    });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(asked).toEqual([jsonUrl(A)]));
    // The button is off while a run is in progress; pressing it anyway starts nothing.
    expect(prepareButton().disabled).toBe(true);
    fireEvent.click(prepareButton());
    fireEvent.click(prepareButton());
    // And the run itself refuses a second start, whatever calls it.
    const controller = prepareControllerFor(bridge);
    const second = controller.start({ root: () => JSON.parse(mem.files()["config.json"]).resources, logger: { report: () => "" } });
    expect(second).toBeNull();
    await act(async () => void (await Promise.resolve()));
    expect(asked).toEqual([jsonUrl(A)]);
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: TEXT_ONLY_JSON });
    await waitFor(() => expect(summary()).not.toBeNull());
    expect(asked).toEqual([jsonUrl(A)]);
    expect(mem.mutations.filter((m) => m === "cacheStatePut")).toHaveLength(1);
    expect(itemRows("saved")).toHaveLength(1);
  });

  test("US-042-AC7: when the run has ended, the button starts a new run", async () => {
    const { mem } = await renderOfflineShell({ isolate: true, items: [pageNode("a", A)], pages: jsonPage(A, TEXT_ONLY_JSON) });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(summary()).not.toBeNull());
    expect(prepareButton().disabled).toBe(false);
    fireEvent.click(prepareButton());
    await waitFor(() => expect(mem.fetchCalls()).toHaveLength(2));
    await waitFor(() => expect(prepareButton().disabled).toBe(false));
  });

  test("US-042-AC7: the run goes on when the person leaves Settings, and the card shows it when they come back", async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    await renderOfflineShell({
      isolate: true,
      items: [pageNode("a", A)],
      pages: jsonPage(A, TEXT_ONLY_JSON),
      override: (host) => ({ fetchPage: (url) => (url === jsonUrl(A) ? hold.promise : host.fetchPage(url)) }),
    });
    await openSettings();
    fireEvent.click(prepareButton());
    await waitFor(() => expect(progressText()).toBe("1 of 1 · Page a"));
    fireEvent.click(document.querySelector('[data-rail="home"]')!);
    await waitFor(() => expect(document.querySelector('[data-card="offline"]')).toBeNull());
    await openSettings();
    expect(progressText()).toBe("1 of 1 · Page a");
    expect(prepareButton().disabled).toBe(true);
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: TEXT_ONLY_JSON });
    await waitFor(() => expect(summary()).not.toBeNull());
  });
});

vi.setConfig({ testTimeout: 15000 });
