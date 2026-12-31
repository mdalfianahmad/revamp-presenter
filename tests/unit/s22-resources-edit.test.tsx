// @vitest-environment jsdom
// Session 22, Alfian's request of 5 December 2026 (verbatim): "Add mawlid diyaul lami to resources,
// remove the memorisation excercises from resources".
//
// The Mawlid half was undone on 31 December 2026 (US-064-AC4, `us-064-tabs.test.tsx`).
// The two Interactive Learning Guides (`alfatihah-memorisation`, `tahiyyat-memorisation`) leave the
// Resources list; "Du'ā` of Memorisation" (a du'ā`) stays. On the shipped host shell, the seeded
// config and the in-memory bridge. The site comparison lives in `s19-resources-seed.test.ts`.
import { describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { isMenu, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode, flattenTree } from "../../src/nav/model";
import { renderPagesShell } from "./helpers/pages-shell";
import { onEachTab, openTabId } from "./helpers/tabs";

process.env.TZ = "UTC";

const TITLE = "No PRD criterion: Alfian's request, 5 December 2026";
const GUIDES = ["https://www.revamp.sg/alfatihah-memorisation", "https://www.revamp.sg/tahiyyat-memorisation"];

function seededList(root: ResourceNode = seedConfig().resources): MenuNode {
  const node = findNode(root, RESOURCES_LIST_ID);
  if (!node || !isMenu(node)) throw new Error("the seed has no Resources list");
  return node;
}
const leaves = (root: ResourceNode) => flattenTree(root).map(({ node }) => node).filter((n): n is PageNode => n.type === "page");
const listPages = () => leaves(seededList());

const entry = () => document.querySelector('[data-rail-entry="resources"]') as HTMLButtonElement;
const openResources = () => act(() => fireEvent.click(entry()));
const view = () => document.querySelector<HTMLElement>('.outlet [data-view="resources"]');
const rows = () => Array.from(view()?.querySelectorAll<HTMLElement>(".list-row") ?? []);
const allLabels = () => onEachTab(() => rows().map((r) => r.getAttribute("data-label")));

describe(`${TITLE}: Resources edits (memorisation guides removed)`, () => {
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

  test("US-041-AC6: an installed session-19 Resources list (with the guides) becomes the new list after Restore default list", async () => {
    await renderPagesShell({
      edit: (c) => {
        // The list as session 19 shipped it: the two guides first in "Other Recitations & Guides".
        const guides = findNode(c.resources, "res-guides") as MenuNode;
        guides.children = [
          { id: "res-alfatihah-memorisation", label: "Al-Fatihah: Memorise the Meaning — Interactive Learning Guide", type: "page", url: GUIDES[0], render: "auto" },
          { id: "res-tahiyyat-memorisation", label: "Tahiyyat: Memorise the Meaning — Interactive Learning Guide", type: "page", url: GUIDES[1], render: "auto" },
          ...guides.children,
        ];
      },
    });
    openResources();
    await waitFor(() => expect(allLabels()).toHaveLength(listPages().length + 2));
    act(() => fireEvent.click(document.querySelector('[data-rail="settings"]')!));
    openTabId("links");
    await waitFor(() => expect(screen.getByRole("button", { name: "Restore default list" })).toBeTruthy());
    act(() => fireEvent.click(screen.getByRole("button", { name: "Restore default list" })));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    });
    openResources();
    await waitFor(() => expect(allLabels()).toEqual(listPages().map((n) => n.label)));
    expect(allLabels().some((l) => l!.includes("Interactive Learning Guide"))).toBe(false);
  });
});
