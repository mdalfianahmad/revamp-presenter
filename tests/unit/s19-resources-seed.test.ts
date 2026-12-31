// @vitest-environment jsdom
// Session 19, Alfian's request of 5 December 2026: "for the resources section, modify it. for any
// resource with slides make sure you show the slides, for any text-only resource, then you show like
// how you did for the previous ones, eg. sayyidul istighfar. include ONLY the resources inside dua &
// azkar, and islamic seasons."
//
// The seeded Resources list is checked against the site's own resources page, stored as
// tests/fixtures/revamp/resources.noscript.html (captured 4 December 2026 by session 17; its two
// sections were compared byte for byte with the live page on 5 December 2026), never against a copy
// of the seed.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { isMenu, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig, seedResources } from "../../src/config/seed";
import { findNode, flattenTree } from "../../src/nav/model";
import { pageTargets } from "../../src/offline/controller";

const SITE_PAGE = readFileSync("tests/fixtures/revamp/resources.noscript.html", "utf8");
const SITE_BASE = "https://www.revamp.sg/";
/** The site's own category keys (`data-category`) of the two sections Alfian named. */
const INCLUDED = ["dua", "calendar"];
/**
 * Session 22, Alfian's request of 5 December 2026: "Add mawlid diyaul lami to resources, remove the
 * memorisation excercises from resources". The site's "Mawlid" category (`data-category="mawlid"`),
 * which the site places between our two sections, and the site's own "Memorisation" cards (the
 * Popular cards typed "Memorisation"): the two Interactive Learning Guides.
 */
const MAWLID = "mawlid";
const MEMORISATION_TYPE = "Memorisation";

interface Item { label: string; url: string }
interface Group { label: string; items: Item[] }
interface Section { label: string; groups: Group[] }
/** Session 22: a section may also hold items of its own (the site's Mawlid card has no subgroup). */
interface ListSection { label: string; items: Item[]; groups: Group[] }

// Session 22: parsed once (the page is read-only here); more helpers read it now.
let parsed: Document | undefined;
const doc = () => (parsed ??= new DOMParser().parseFromString(SITE_PAGE, "text/html"));

function cards(root: Element): Item[] {
  return Array.from(root.querySelectorAll("a.rr-card")).map((a) => ({
    label: a.querySelector(".rr-card-text")!.textContent!,
    url: new URL(a.getAttribute("href")!, SITE_BASE).href,
  }));
}

/** The site's resources page, the two included sections, in page order. */
function siteSections(): Section[] {
  return INCLUDED.map((key) => {
    const section = doc().querySelector(`section.rr-category[data-category="${key}"]`)!;
    return {
      label: section.querySelector(".rr-category-title")!.textContent!,
      groups: Array.from(section.querySelectorAll(".rr-subgroup")).map((g) => ({
        label: g.querySelector(".rr-subgroup-title")!.textContent!,
        items: cards(g),
      })),
    };
  });
}

/** Session 22: the links of the site's cards typed "Memorisation" (the memorisation exercises). */
function memorisationUrls(): string[] {
  return Array.from(doc().querySelectorAll("a.rr-popular-card"))
    .filter((a) => a.querySelector(".rr-card-type")?.textContent === MEMORISATION_TYPE)
    .map((a) => new URL(a.getAttribute("href")!, SITE_BASE).href);
}

/** Session 22: the site's Mawlid category: its heading and its one card (no subgroup on the site). */
function siteMawlid(): ListSection {
  const section = doc().querySelector(`section.rr-category[data-category="${MAWLID}"]`)!;
  return {
    label: section.querySelector(".rr-category-title")!.textContent!,
    items: Array.from(section.querySelectorAll("a.rr-collection")).map((a) => ({
      label: a.querySelector("h3")!.textContent!,
      url: new URL(a.getAttribute("href")!, SITE_BASE).href,
    })),
    groups: [],
  };
}

/**
 * Session 22: the expected Resources list, from the site page: Du'ā` & Ażkār without the
 * memorisation exercises, then Mawlid, then Islamic Seasons (the site's order).
 */
function expectedSections(): ListSection[] {
  const removed = memorisationUrls();
  const [dua, seasons] = siteSections().map((s) => ({
    label: s.label,
    items: [] as Item[],
    groups: s.groups.map((g) => ({ label: g.label, items: g.items.filter((i) => !removed.includes(i.url)) })),
  }));
  return [dua, siteMawlid(), seasons];
}

/** Every link of the page outside the expected list (Popular, Qasidah, Audio, Notes, PDF, More, the removed guides). */
function otherSiteUrls(): string[] {
  const d = doc();
  const included = expectedSections().flatMap((s) => [...s.items, ...s.groups.flatMap((g) => g.items)]).map((i) => i.url);
  const all = Array.from(d.querySelectorAll("a[href]")).flatMap((a) => {
    try {
      return [new URL(a.getAttribute("href")!, SITE_BASE).href];
    } catch {
      return [];
    }
  });
  return [...new Set(all)].filter((u) => !included.includes(u));
}

function resourcesNode(root: ResourceNode = seedResources()): MenuNode {
  const node = findNode(root, RESOURCES_LIST_ID);
  if (!node || !isMenu(node)) throw new Error("the seed has no Resources list");
  return node;
}

function seededSections(): ListSection[] {
  const asItem = (n: ResourceNode): Item => ({ label: n.label, url: (n as PageNode).url });
  return resourcesNode().children.map((section) => {
    if (!isMenu(section)) throw new Error(`${section.id} is not a section`);
    return {
      label: section.label,
      items: section.children.filter((n) => !isMenu(n)).map(asItem),
      // US-062: a group that follows a page of its own is checked in us-061-website-lists.test.tsx.
      groups: section.children.filter(isMenu).filter((g) => !g.site).map((group) => {
        if (group.children.some(isMenu)) throw new Error(`${group.id} has a group inside it`);
        return { label: group.label, items: group.children.map(asItem) };
      }),
    };
  });
}

/** Every item of the list, in the order the list shows them (a section's own items before its subgroups). */
const seededItems = () =>
  resourcesNode().children.flatMap((s) => (isMenu(s) ? [...s.children.filter((n) => !isMenu(n)), ...s.children.filter(isMenu).filter((g) => !g.site).flatMap((g) => g.children)] : []));

describe("No PRD criterion: Alfian's request, 5 December 2026: the Resources list seed", () => {
  test("No PRD criterion: Alfian's request, 5 December 2026: the site fixture holds the two sections (33 items, 9 subgroups), so the comparison below is not empty", () => {
    const site = siteSections();
    expect(site).toHaveLength(2);
    expect(site.flatMap((s) => s.groups)).toHaveLength(9);
    expect(site.flatMap((s) => s.groups.flatMap((g) => g.items))).toHaveLength(33);
  });

  test("No PRD criterion: Alfian's request, 5 December 2026: the seeded Resources list is exactly the site's Du'ā` & Ażkār (without the two memorisation guides), Mawlid and Islamic Seasons sections: 3 sections, 9 subgroups, 32 items, labels and links as on the site, in site order", () => {
    expect(seededSections()).toEqual(expectedSections());
    expect(resourcesNode().children).toHaveLength(3);
    expect(resourcesNode().children.flatMap((s) => (isMenu(s) ? s.children.filter(isMenu).filter((g) => !g.site) : []))).toHaveLength(9);
    expect(seededItems()).toHaveLength(32);
  });

  test("No PRD criterion: Alfian's request, 5 December 2026: every Resources item is a page with render auto on www.revamp.sg", () => {
    for (const item of seededItems()) {
      expect(item.type, item.id).toBe("page");
      expect((item as PageNode).render, item.id).toBe("auto");
      expect(new URL((item as PageNode).url).protocol, item.id).toBe("https:");
      expect(new URL((item as PageNode).url).host, item.id).toBe("www.revamp.sg");
    }
  });

  test("No PRD criterion: Alfian's request, 5 December 2026: nothing from the site's other sections is in the Resources list", () => {
    const others = otherSiteUrls();
    expect(others.length).toBeGreaterThan(20);
    const urls = seededItems().map((n) => (n as PageNode).url);
    expect(urls.filter((u) => others.includes(u))).toEqual([]);
  });

  test("No PRD criterion: Alfian's request, 5 December 2026: the Resources list is part of the resource tree, below Home, with ids unique in the whole tree", () => {
    const root = seedResources();
    expect(root.children.map((n) => n.id)).toContain(RESOURCES_LIST_ID);
    expect(resourcesNode(root).layout).toBe("list");
    const ids = flattenTree(root).map(({ node }) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("No PRD criterion: Alfian's request, 5 December 2026: the embedded resources site is no longer configured (resourcesSite is gone); Sunnah keeps its block", () => {
    const config = seedConfig() as Record<string, unknown>;
    expect(config.resourcesSite).toBeUndefined();
    expect(seedConfig().sunnah.url).toBe("https://sunnah.com");
    expect(seedConfig().rail.entries.map((e) => e.view)).toEqual(["resources", "qasidah", "mawlid", "pdfs"]);
  });

  test("US-042-AC1: Prepare for offline takes every Resources page among its pages, in list order", () => {
    const targets = pageTargets(seedResources());
    const ids = targets.map((t) => t.id);
    const items = seededItems();
    for (const item of items) expect(ids, item.id).toContain(item.id);
    const mine = targets.filter((t) => items.some((i) => i.id === t.id));
    expect(mine.map((t) => t.url)).toEqual(items.map((i) => (i as PageNode).url));
  });
});
