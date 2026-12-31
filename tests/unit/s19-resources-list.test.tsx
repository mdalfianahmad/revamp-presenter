// @vitest-environment jsdom
// Session 19, Alfian's request of 5 December 2026: the Resources rail entry shows a native list of
// the site's Du'ā` & Ażkār and Islamic Seasons resources, built like the READ / NOR itineraries:
// every item is a `page` with `render: auto`, so a page with slide images opens in the slides viewer
// and a text-only page (sayyidul-istighfar, captured from the live site) opens as centred text, and
// either can be sent. On the shipped host shell, the seeded config and the in-memory bridge.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { isMenu, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode } from "../../src/nav/model";
import { extractPage } from "../../src/pages/extract";
import { sanitizePageHtml } from "../../src/pages/sanitize";
import { DOA_JSON, jsonPage, read, renderPagesShell } from "./helpers/pages-shell";
import { renderOfflineShell } from "./helpers/offline-shell";
import { CHALLENGE, SEED_SUNNAH } from "./helpers/sunnah-shell";

process.env.TZ = "UTC";

const SAYYIDUL_JSON = read("tests/fixtures/revamp/sayyidul-istighfar.format-json.json");
const SAYYIDUL = extractPage(SAYYIDUL_JSON, "application/json")!;
const DOA = extractPage(DOA_JSON, "application/json")!;
const SAVED_AT = "2026-12-01T08:30:00.000Z";
const TITLE = "No PRD criterion: Alfian's request, 5 December 2026";

function seededList(): MenuNode {
  const node = findNode(seedConfig().resources, RESOURCES_LIST_ID);
  if (!node || !isMenu(node)) throw new Error("the seed has no Resources list");
  return node;
}
const sections = () => seededList().children as MenuNode[];
// Session 22 (ruling F): a section may hold its own items (Mawlid) before its subgroups.
const groups = () => sections().flatMap((s) => s.children.filter(isMenu));
const items = () => sections().flatMap((s) => [...s.children.filter((n) => !isMenu(n)), ...s.children.filter(isMenu).flatMap((g) => g.children)]) as PageNode[];
/** The seeded Resources item whose link ends with `/slug`. */
const bySlug = (slug: string) => items().find((n) => n.url.endsWith(`/${slug}`))!;

const entry = () => document.querySelector('[data-rail-entry="resources"]') as HTMLButtonElement;
const openResources = () => act(() => fireEvent.click(entry()));
const view = () => document.querySelector<HTMLElement>('.outlet [data-view="resources"]');
const rows = () => Array.from(view()?.querySelectorAll<HTMLElement>(".list-row") ?? []);
const row = (node: ResourceNode) => view()!.querySelector<HTMLElement>(`.list-row[data-node-id="${node.id}"]`)!;
const crumbs = () => Array.from(document.querySelectorAll("[data-crumb]")).map((c) => c.textContent);
const state = () => document.querySelector("[data-page-state]")?.getAttribute("data-page-state");
const textBody = () => document.querySelector<HTMLElement>("[data-text-body]");
const sendMounted = () => waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));
const send = () => act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));

/** The doa heading of the text page, exactly as stored in the fixture (PRD "Text rule"). */
function storedArabic(): string {
  const { mainContent } = JSON.parse(SAYYIDUL_JSON) as { mainContent: string };
  return new DOMParser().parseFromString(mainContent, "text/html").querySelector("h2")!.textContent!;
}

beforeEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});
afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

describe(`${TITLE}: Resources as a native list`, () => {
  test(`${TITLE}: the Resources rail entry opens the list: three section headings (session 22), subgroup headings beneath them (nine, ten since US-062) and the items in site order`, async () => {
    await renderPagesShell();
    openResources();
    await waitFor(() => expect(view()).not.toBeNull());
    expect(crumbs()).toEqual(["Home", "Resources"]);
    const sectionEls = Array.from(view()!.querySelectorAll<HTMLElement>('[data-list-group][data-group-depth="1"]'));
    expect(sectionEls.map((s) => s.querySelector(":scope > [data-group-title]")!.textContent)).toEqual(sections().map((s) => s.label));
    expect(sectionEls.map((s) => s.querySelector(":scope > [data-group-title]")!.tagName)).toEqual(["H2", "H2", "H2"]);
    const groupEls = Array.from(view()!.querySelectorAll<HTMLElement>('[data-list-group][data-group-depth="2"]'));
    expect(groupEls.map((g) => g.querySelector(":scope > [data-group-title]")!.textContent)).toEqual(groups().map((g) => g.label));
    expect(groupEls.every((g) => g.querySelector(":scope > [data-group-title]")!.tagName === "H3")).toBe(true);
    // Each subgroup sits inside its own section.
    for (const [i, section] of sections().entries()) {
      const inside = Array.from(sectionEls[i].querySelectorAll('[data-group-depth="2"] > [data-group-title]')).map((h) => h.textContent);
      expect(inside).toEqual(section.children.filter(isMenu).map((g) => g.label));
    }
    expect(rows().map((r) => r.getAttribute("data-label"))).toEqual(items().map((n) => n.label));
    // Rows are numbered within their subgroup, with a tag, like the itinerary rows.
    const first = groupEls[0].querySelectorAll("[data-row-number]");
    expect(Array.from(first).map((n) => n.textContent)).toEqual(groups()[0].children.map((_, i) => String(i + 1)));
    expect(rows().every((r) => r.querySelector("[data-row-tag]")?.textContent === "Page")).toBe(true);
    // A list has no Send (US-028-AC1: lists have none).
    expect(document.querySelectorAll(".outlet [data-send-to-screen]")).toHaveLength(0);
  });

  test(`${TITLE}: the Resources view is no longer the embedded website (no surface is opened), while Sunnah still embeds sunnah.com`, async () => {
    const { mem } = await renderPagesShell({ pages: { [SEED_SUNNAH]: CHALLENGE } });
    openResources();
    await waitFor(() => expect(view()).not.toBeNull());
    expect(mem.sunnahSurface()).toBeNull();
    expect(mem.sunnahOpens()).toBe(0);
    expect(document.querySelector("[data-resources-area], [data-resources-state]")).toBeNull();
    act(() => fireEvent.click(document.querySelector('[data-rail="sunnah"]')!));
    await waitFor(() => expect(document.querySelector("[data-sunnah-state]")?.getAttribute("data-sunnah-state")).toBe("ready"));
    expect(mem.sunnahSurface()!.url).toBe(SEED_SUNNAH);
  });

  test("US-011-AC4: a Resources item whose page has slide images (render auto) opens in the slides viewer and Send sends its slides", async () => {
    const item = bySlug("doa-before-studying");
    expect(item.render).toBe("auto");
    const { mem } = await renderPagesShell({ pages: jsonPage(item.url, DOA_JSON) });
    openResources();
    await waitFor(() => expect(view()).not.toBeNull());
    act(() => fireEvent.click(row(item)));
    await waitFor(() => expect(state()).toBe("slides"));
    expect(crumbs()).toEqual(["Home", "Resources", item.label]);
    await sendMounted();
    send();
    expect(mem.snapshot()).toMatchObject({ audience: "live", live: { kind: "slides", title: item.label, payload: { images: DOA.images, index: 0 } } });
    // Back returns to the list, where the item's tag now says what was found (US-009-AC5).
    act(() => fireEvent.click(screen.getByRole("button", { name: "Back" })));
    await waitFor(() => expect(view()).not.toBeNull());
    await waitFor(() => expect(row(item).querySelector("[data-row-tag]")!.textContent).toBe("Slides"));
  });

  test("US-011-AC4: the text-only Resources item (sayyidul-istighfar, no slide images) opens as text, the Arabic as stored, and Send sends kind text", async () => {
    const item = bySlug("sayyidul-istighfar");
    expect(item.render).toBe("auto");
    const { mem } = await renderPagesShell({ pages: jsonPage(item.url, SAYYIDUL_JSON) });
    openResources();
    await waitFor(() => expect(view()).not.toBeNull());
    act(() => fireEvent.click(row(item)));
    await waitFor(() => expect(state()).toBe("text"));
    expect(textBody()!.querySelector("h2")!.textContent).toBe(storedArabic());
    await sendMounted();
    send();
    expect(mem.snapshot()).toMatchObject({
      audience: "live",
      live: { kind: "text", title: item.label, payload: { html: sanitizePageHtml(SAYYIDUL.html, SAYYIDUL.images), zoom: 160, scroll: 0 } },
    });
  });

  test("US-043-AC3: offline, with a Resources page in the cache, it opens from the saved copy with its date and still sends", async () => {
    const item = bySlug("sayyidul-istighfar");
    const { mem } = await renderOfflineShell({
      cached: [{ url: item.url, page: SAYYIDUL, found: "text", at: SAVED_AT }],
      override: () => ({ fetchPage: () => Promise.reject(new Error("PAGE-OFFLINE: no network")) }),
    });
    openResources();
    await waitFor(() => expect(view()).not.toBeNull());
    act(() => fireEvent.click(row(item)));
    await waitFor(() => expect(document.querySelector("[data-saved-copy]")?.textContent).toContain("Saved copy from"));
    expect(state()).toBe("text");
    await sendMounted();
    send();
    expect(mem.snapshot()).toMatchObject({ audience: "live", live: { kind: "text", payload: { html: sanitizePageHtml(SAYYIDUL.html, SAYYIDUL.images) } } });
  });

  test("US-041-AC2: a label edited in Settings, Resource links, shows in the Resources list without a restart", async () => {
    const item = bySlug("tahlil");
    const { store } = await renderPagesShell();
    await act(async () => {
      await store().update((d) => {
        (findNode(d.resources, item.id) as PageNode).label = "Fixture tahlil";
      });
    });
    openResources();
    await waitFor(() => expect(view()).not.toBeNull());
    expect(row(item).getAttribute("data-label")).toBe("Fixture tahlil");
  });

  test("US-041-AC6: an installed config without the Resources list says how to get it; Restore default list brings the list back", async () => {
    await renderPagesShell({
      edit: (c) => {
        c.resources.children = c.resources.children.filter((n) => n.id !== RESOURCES_LIST_ID);
      },
    });
    openResources();
    await waitFor(() => expect(document.querySelector('[data-view="resources"] [data-resources-missing]')).not.toBeNull());
    expect(rows()).toHaveLength(0);
    act(() => fireEvent.click(document.querySelector('[data-rail="settings"]')!));
    await waitFor(() => expect(screen.getByRole("button", { name: "Restore default list" })).toBeTruthy());
    act(() => fireEvent.click(screen.getByRole("button", { name: "Restore default list" })));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    });
    expect(document.querySelector(`[data-resource-list] [data-node-id="${RESOURCES_LIST_ID}"]`)).not.toBeNull();
    openResources();
    await waitFor(() => expect(rows()).toHaveLength(items().length));
    expect(document.querySelector("[data-resources-missing]")).toBeNull();
  });
});
