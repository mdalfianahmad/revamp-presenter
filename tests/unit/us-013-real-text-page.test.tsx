// @vitest-environment jsdom
// Session 12: revamp.sg pages without slides (Alfian, 4 December 2026: "the ones without slides
// give a failure"). On the shipped host shell and the SEEDED resource tree, with pages captured
// from the live site on 4 December 2026 (tests/fixtures/revamp/):
// - read-itinerary.format-json.json: the site's own READ itinerary, which links every item;
// - sayyidul-istighfar.format-json.json: READ/NOR item 9, a page with text and no slide images.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { isMenu, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { seedConfig } from "../../src/config/seed";
import { extractPage } from "../../src/pages/extract";
import { sanitizePageHtml } from "../../src/pages/sanitize";
import { jsonPage, openItem, read, renderPagesShell } from "./helpers/pages-shell";
import { renderOfflineShell } from "./helpers/offline-shell";

process.env.TZ = "UTC";

const ITINERARY_JSON = read("tests/fixtures/revamp/read-itinerary.format-json.json");
const SAYYIDUL_JSON = read("tests/fixtures/revamp/sayyidul-istighfar.format-json.json");
const SAYYIDUL = extractPage(SAYYIDUL_JSON, "application/json")!;
const SAVED_AT = "2026-12-01T08:30:00.000Z";

function list(id: "read" | "nor"): ResourceNode[] {
  const root = seedConfig().resources;
  const programme = root.children.find((n) => n.id === (id === "read" ? "revamp" : "relite")) as MenuNode;
  const menu = programme.children.find((n) => n.id === id);
  if (!menu || !isMenu(menu)) throw new Error(`seed has no ${id} list`);
  return menu.children;
}
/** READ item `n` (1-based) of the seed. */
const readItem = (n: number) => list("read")[n - 1] as PageNode;

/** The site's own itinerary: item number to the address it links, resolved against the site. */
function siteItinerary(): Map<number, string> {
  const data = JSON.parse(ITINERARY_JSON) as { mainContent: string; website: { baseUrl: string } };
  const doc = new DOMParser().parseFromString(data.mainContent, "text/html");
  const links = new Map<number, string>();
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    const n = /^(\d+)\)/.exec(a.textContent ?? "");
    if (n) links.set(Number(n[1]), new URL(a.getAttribute("href")!, `${data.website.baseUrl}/`).href);
  }
  return links;
}

/** The page's Arabic heading (the doa itself) as stored in the fixture (PRD "Text rule": shown exactly). */
function storedArabic(): string {
  const { mainContent } = JSON.parse(SAYYIDUL_JSON) as { mainContent: string };
  return new DOMParser().parseFromString(mainContent, "text/html").querySelector("h2")!.textContent!;
}

const state = () => document.querySelector("[data-page-state]")?.getAttribute("data-page-state");
const textBody = () => document.querySelector<HTMLElement>("[data-text-body]");
const tag = (label: string) => document.querySelector(`[data-view="list"] [data-label="${label}"] [data-row-tag]`)?.textContent;
const sendMounted = () => waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));
const send = () => act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));

beforeEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});
afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

describe("S12 seeded links", () => {
  test("US-009-AC1: every seeded READ page item links to the page revamp.sg's own itinerary links for that item number", () => {
    const site = siteItinerary();
    const pages = list("read").flatMap((node, i) => (node.type === "page" ? [{ n: i + 1, url: (node as PageNode).url }] : []));
    expect(pages.map((p) => p.n)).toEqual([1, 2, 4, 6, 8, 9, 10, 11]);
    expect(pages.map((p) => ({ n: p.n, url: p.url }))).toEqual(pages.map((p) => ({ n: p.n, url: site.get(p.n) })));
  });

  test("US-009-AC2: the NOR page items link to the same pages as READ", () => {
    const urls = (items: ResourceNode[]) => items.map((n) => (n.type === "page" ? (n as PageNode).url : n.type));
    const [read, nor] = [urls(list("read")), urls(list("nor"))];
    expect(nor.filter((_, i) => i !== 6)).toEqual(read.filter((_, i) => i !== 6));
  });
});

describe("S12 a page without slide images", () => {
  test("US-013-AC4: READ item 9 on the real page (no slide images) opens as text and Send sends kind text with the sanitised content, zoom and scroll 0", async () => {
    const item = readItem(9);
    const { mem } = await renderPagesShell({ pages: jsonPage(item.url, SAYYIDUL_JSON) });
    openItem(item.label);
    await waitFor(() => expect(state()).toBe("text"));
    // The host view shows the text, the Arabic exactly as stored.
    expect(textBody()!.querySelector("h2")!.textContent).toBe(storedArabic());
    expect(textBody()!.querySelector('h2 span[lang="ar"]')!.getAttribute("dir")).toBe("rtl");
    await sendMounted();
    send();
    expect(mem.snapshot()).toMatchObject({
      audience: "live",
      live: { kind: "text", title: item.label, payload: { html: sanitizePageHtml(SAYYIDUL.html, SAYYIDUL.images), zoom: 160, scroll: 0 } },
    });
  });

  test("US-009-AC5: an auto item on the real text page reads \"Page\" before and after its first fetch, and opens as text", async () => {
    const item = readItem(1);
    expect(item.render).toBe("auto");
    await renderPagesShell({ pages: jsonPage(item.url, SAYYIDUL_JSON) });
    act(() => fireEvent.click(screen.getByRole("button", { name: "REVAMP" })));
    act(() => fireEvent.click(screen.getByRole("button", { name: "READ" })));
    expect(tag(item.label)).toBe("Page");
    openItem(item.label);
    await waitFor(() => expect(state()).toBe("text"));
    act(() => fireEvent.click(screen.getByRole("button", { name: "Back" })));
    await waitFor(() => expect(tag(item.label)).toBe("Page"));
  });

  test("US-043-AC3: offline, with the page in the cache, READ item 9 shows the saved text with its date and still sends kind text", async () => {
    const item = readItem(9);
    const { mem } = await renderOfflineShell({
      cached: [{ url: item.url, page: SAYYIDUL, found: "text", at: SAVED_AT }],
      override: () => ({ fetchPage: () => Promise.reject(new Error("PAGE-OFFLINE: no network")) }),
    });
    openItem(item.label);
    await waitFor(() => expect(document.querySelector("[data-saved-copy]")?.textContent).toContain("Saved copy from"));
    expect(state()).toBe("text");
    expect(textBody()!.querySelector("h2")!.textContent).toBe(storedArabic());
    await sendMounted();
    send();
    expect(mem.snapshot()).toMatchObject({ audience: "live", live: { kind: "text", payload: { html: sanitizePageHtml(SAYYIDUL.html, SAYYIDUL.images), scroll: 0 } } });
  });
});
