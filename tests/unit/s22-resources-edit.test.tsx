// @vitest-environment jsdom
// Session 22, Alfian's request of 5 December 2026 (verbatim): "Add mawlid diyaul lami to resources,
// remove the memorisation excercises from resources".
//
// The two Interactive Learning Guides (`alfatihah-memorisation`, `tahiyyat-memorisation`) leave the
// Resources list; "Du'ā` of Memorisation" (a du'ā`) stays. The site's "Mawlid" category, which the
// site places between "Du'ā` & Ażkār" and "Islamic Seasons", becomes a section of the list with its
// one card, "Mawlid Ad-Ḍiyā`ul-Lāmi'" (https://www.revamp.sg/ad-diya-ul-lami), a page with
// `render: auto` that opens and sends like the other items. On the shipped host shell, the seeded
// config and the in-memory bridge. The site comparison lives in `s19-resources-seed.test.ts`.
import { describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { isMenu, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode, flattenTree } from "../../src/nav/model";
import { extractPage } from "../../src/pages/extract";
import { DOA_JSON, jsonPage, renderPagesShell } from "./helpers/pages-shell";

process.env.TZ = "UTC";

const TITLE = "No PRD criterion: Alfian's request, 5 December 2026";
const SITE_PAGE = readFileSync("tests/fixtures/revamp/resources.noscript.html", "utf8");
const DOA = extractPage(DOA_JSON, "application/json")!;
const GUIDES = ["https://www.revamp.sg/alfatihah-memorisation", "https://www.revamp.sg/tahiyyat-memorisation"];
const MAWLID_URL = "https://www.revamp.sg/ad-diya-ul-lami";

/** The site's Mawlid category heading and its card title, as stored in the fixture (the page is parsed once). */
let mawlidCache: { heading: string; card: string } | undefined;
const siteMawlid = () => {
  if (!mawlidCache) {
    const section = new DOMParser().parseFromString(SITE_PAGE, "text/html").querySelector('section.rr-category[data-category="mawlid"]')!;
    mawlidCache = { heading: section.querySelector(".rr-category-title")!.textContent!, card: section.querySelector("a.rr-collection h3")!.textContent! };
  }
  return mawlidCache;
};

function seededList(root: ResourceNode = seedConfig().resources): MenuNode {
  const node = findNode(root, RESOURCES_LIST_ID);
  if (!node || !isMenu(node)) throw new Error("the seed has no Resources list");
  return node;
}
const sections = () => seededList().children as MenuNode[];
const leaves = (root: ResourceNode) => flattenTree(root).map(({ node }) => node).filter((n): n is PageNode => n.type === "page");
const listPages = () => leaves(seededList());
const mawlidSection = () => sections().find((s) => s.label === siteMawlid().heading)!;
const mawlidItem = () => mawlidSection().children[0] as PageNode;

const entry = () => document.querySelector('[data-rail-entry="resources"]') as HTMLButtonElement;
const openResources = () => act(() => fireEvent.click(entry()));
const view = () => document.querySelector<HTMLElement>('.outlet [data-view="resources"]');
const rows = () => Array.from(view()?.querySelectorAll<HTMLElement>(".list-row") ?? []);
const row = (node: ResourceNode) => view()!.querySelector<HTMLElement>(`.list-row[data-node-id="${node.id}"]`)!;
const sectionTitles = () => Array.from(view()!.querySelectorAll('[data-group-depth="1"] > h2[data-group-title]')).map((h) => h.textContent);
const crumbs = () => Array.from(document.querySelectorAll("[data-crumb]")).map((c) => c.textContent);
const state = () => document.querySelector("[data-page-state]")?.getAttribute("data-page-state");
const sendMounted = () => waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));
const send = () => act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));

describe(`${TITLE}: Resources edits (Mawlid added, memorisation guides removed)`, () => {
  test(`${TITLE}: the two memorisation guides (Interactive Learning Guides) are not in the Resources list; Du'ā\` of Memorisation, read-itinerary and tahlil stay`, () => {
    const urls = listPages().map((n) => n.url);
    for (const url of GUIDES) expect(urls, url).not.toContain(url);
    expect(listPages().some((n) => n.label.includes("Interactive Learning Guide"))).toBe(false);
    expect(urls).toContain("https://www.revamp.sg/doa-of-memorisation");
    const guides = findNode(seededList(), "res-guides") as MenuNode;
    expect(guides.children.map((n) => (n as PageNode).url)).toEqual(["https://www.revamp.sg/read-itinerary", "https://www.revamp.sg/tahlil"]);
    // Nowhere else in the seeded tree either.
    expect(leaves(seedConfig().resources).filter((n) => GUIDES.includes(n.url))).toEqual([]);
  });

  test(`${TITLE}: the Mawlid section sits between Du'ā\` & Ażkār and Islamic Seasons and holds one page, the site's card, render auto`, () => {
    const { heading, card } = siteMawlid();
    expect(sections().map((s) => s.label)).toEqual(["Du'ā` & Ażkār", heading, "Islamic Seasons"]);
    expect(mawlidSection().children).toHaveLength(1);
    expect(mawlidItem()).toMatchObject({ type: "page", label: card, url: MAWLID_URL, render: "auto" });
    // Its id is unique in the tree (RECHARGE links the same page under its own id).
    const ids = flattenTree(seedConfig().resources).map(({ node }) => node.id);
    expect(ids.filter((id) => id === mawlidItem().id)).toHaveLength(1);
  });

  test(`${TITLE}: the Resources view shows the Mawlid heading between the other two and its item opens in the slides viewer, and Send sends its slides`, async () => {
    const item = mawlidItem();
    const { mem } = await renderPagesShell({ pages: jsonPage(item.url, DOA_JSON) });
    openResources();
    await waitFor(() => expect(view()).not.toBeNull());
    expect(sectionTitles()).toEqual(sections().map((s) => s.label));
    expect(sectionTitles()[1]).toBe(siteMawlid().heading);
    const mawlidEl = view()!.querySelector<HTMLElement>(`[data-list-group="${mawlidSection().id}"]`)!;
    expect(Array.from(mawlidEl.querySelectorAll(".list-row")).map((r) => r.getAttribute("data-label"))).toEqual([item.label]);
    expect(mawlidEl.querySelector("[data-row-number]")!.textContent).toBe("1");
    expect(view()!.querySelector('.list-row[data-label*="Interactive Learning Guide"]')).toBeNull();
    act(() => fireEvent.click(row(item)));
    await waitFor(() => expect(state()).toBe("slides"));
    expect(crumbs()).toEqual(["Home", "Resources", item.label]);
    await sendMounted();
    send();
    expect(mem.snapshot()).toMatchObject({ audience: "live", live: { kind: "slides", title: item.label, payload: { images: DOA.images, index: 0 } } });
  });

  test("US-041-AC6: an installed session-19 Resources list (guides, no Mawlid) becomes the new list after Restore default list", async () => {
    await renderPagesShell({
      edit: (c) => {
        // The list as session 19 shipped it: no Mawlid section, the two guides first in "Other Recitations & Guides".
        const list = seededList(c.resources);
        list.children = list.children.filter((s) => !s.label.startsWith("Mawlid"));
        const guides = findNode(c.resources, "res-guides") as MenuNode;
        guides.children = [
          { id: "res-alfatihah-memorisation", label: "Al-Fatihah: Memorise the Meaning — Interactive Learning Guide", type: "page", url: GUIDES[0], render: "auto" },
          { id: "res-tahiyyat-memorisation", label: "Tahiyyat: Memorise the Meaning — Interactive Learning Guide", type: "page", url: GUIDES[1], render: "auto" },
          ...guides.children,
        ];
      },
    });
    openResources();
    await waitFor(() => expect(rows()).toHaveLength(33));
    expect(sectionTitles()).toEqual(["Du'ā` & Ażkār", "Islamic Seasons"]);
    act(() => fireEvent.click(document.querySelector('[data-rail="settings"]')!));
    await waitFor(() => expect(screen.getByRole("button", { name: "Restore default list" })).toBeTruthy());
    act(() => fireEvent.click(screen.getByRole("button", { name: "Restore default list" })));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    });
    openResources();
    await waitFor(() => expect(rows()).toHaveLength(listPages().length));
    expect(rows()).toHaveLength(32);
    expect(sectionTitles()).toEqual(sections().map((s) => s.label));
    expect(rows().map((r) => r.getAttribute("data-label"))).toEqual(listPages().map((n) => n.label));
    expect(row(mawlidItem())).not.toBeNull();
    expect(rows().some((r) => GUIDES.some((g) => r.getAttribute("data-node-id") === `res-${g.split("/").pop()}`))).toBe(false);
  });
});
