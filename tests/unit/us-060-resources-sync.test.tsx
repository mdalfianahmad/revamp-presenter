// @vitest-environment jsdom
// US-060: the Resources list follows https://www.revamp.sg/resources. The fixture is the library
// part of the real page, as served on 30 December 2026.
import { describe, expect, test } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { isMenu, type AppConfig, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { RAMADAN_INTENTIONS_ID, RAMADAN_LIST_ID, RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode, flattenTree } from "../../src/nav/model";
import { mergeLibrary } from "../../src/resources/merge";
import { parseLibrary } from "../../src/resources/parse";
import { read, renderPagesShell } from "./helpers/pages-shell";
import { onEachTab, openTabId } from "./helpers/tabs";

const HTML = read("tests/fixtures/revamp/resources-library.html");
// US-062: Resources also holds the Ramadan group, read from its own page when the view opens.
const RAMADAN = read("tests/fixtures/revamp/ramadhan-qasaid-list.html");
const GEMS = read("tests/fixtures/revamp/ramadan-gems-index.html");
const siteUrl = (id: string) => (findNode(seedConfig().resources, id) as MenuNode).site!.url;
const listOf = (c: AppConfig) => findNode(c.resources, RESOURCES_LIST_ID) as MenuNode;
const seedList = () => listOf(seedConfig());
const URL_OF = seedList().site!.url;
const pages = (n: MenuNode) => flattenTree(n).map((x) => x.node).filter((x): x is PageNode => x.type === "page");
const labels = (n: MenuNode) => pages(n).map((p) => p.label);
const page = (body: string) => ({ status: 200, contentType: "text/html", body });
const merge = (list: MenuNode, html: string) => mergeLibrary(list, parseLibrary(html, URL_OF));
const merged = (list: MenuNode, html: string): MenuNode => {
  const r = merge(list, html);
  if (r.status !== "ok") throw new Error(r.status);
  return r.list;
};
const card = (slug: string, label: string) => `<a class="rr-card" href="/${slug}"><span class="rr-card-text">${label}</span></a>`;
const after = (slug: string, add: string) => HTML.replace(new RegExp(`(<a class="rr-card"\\s+href="/${slug}"[\\s\\S]*?</a>)`), `$1${add}`);
const without = (slug: string) => HTML.replace(new RegExp(`<a class="rr-card"\\s+href="/${slug}"[\\s\\S]*?</a>`), "");
const parentOf = (root: MenuNode, url: string): MenuNode | undefined =>
  flattenTree(root).map((x) => x.node).find((n: ResourceNode): n is MenuNode => isMenu(n) && n.children.some((c) => c.url === url));

describe("US-060 the Resources list follows the website", () => {
  test("US-060-AC1: the real page gives the list the app is seeded with: nothing is added, removed or renamed", () => {
    expect(labels(merged(seedList(), HTML))).toEqual(labels(seedList()));
    expect(merged(seedList(), HTML).children).toEqual(seedList().children);
  });

  test("US-060-AC1: a page added on the site is added in the same group, at the same place, and opens like the others", () => {
    const out = merged(seedList(), after("doa-after-surah-yasin", card("doa-new", " New  Du'ā` ")));
    const added = pages(out).find((p) => p.label === "New Du'ā`")!;
    expect(added).toMatchObject({ id: "res-doa-new", type: "page", render: "auto", url: new URL("/doa-new", URL_OF).href });
    const group = parentOf(out, added.url)!;
    expect(group.id).toBe("res-dua");
    const at = group.children.indexOf(added);
    expect(group.children[at - 1].id).toBe("res-doa-after-surah-yasin");
  });

  test("US-060-AC1: a page first in its group on the site goes first; a new group is made for a new heading", () => {
    const first = merged(seedList(), HTML.replace(/(<a class="rr-card" href="\/doa-after-azan")/, `${card("zero", "Zero")}$1`));
    expect((findNode(first, "res-dua") as MenuNode).children[0].label).toBe("Zero");
    const html = HTML.replace(/(<section class="rr-category" data-category="calendar">\s*<div>\s*<h2[^>]*>[^<]*<\/h2>)/, `$1<div class="rr-subgroup"><h3 class="rr-subgroup-title">Rajab</h3>${card("rajab", "Rajab doa")}</div>`);
    expect(html).not.toBe(HTML);
    const section = findNode(merged(seedList(), html), "res-seasons") as MenuNode;
    const group = section.children.find((c) => c.label === "Rajab") as MenuNode;
    expect(group.children.map((c) => c.label)).toEqual(["Rajab doa"]);
  });

  test("US-060-AC2: a page renamed on the site is renamed; a label changed in Settings stays", () => {
    const html = HTML.replace("Tahlīl</span>", "Tahlīl (new)</span>").replace("The Rajab Istighfār</span>", "Site name</span>");
    const mine = seedList();
    findNode(mine, "res-the-rajab-istighfar")!.label = "My name";
    const out = merged(mine, html);
    expect(findNode(out, "res-tahlil")!.label).toBe("Tahlīl (new)");
    expect(findNode(out, "res-the-rajab-istighfar")!.label).toBe("My name");
  });

  test("US-060-AC2: a link changed in Settings stays, and the site's own link is not added beside it", () => {
    const mine = seedList();
    (findNode(mine, "res-tahlil") as PageNode).url = "https://example.org/tahlil";
    const once = merged(mine, HTML);
    const twice = merged(once, HTML);
    for (const out of [once, twice]) {
      expect((findNode(out, "res-tahlil") as PageNode).url).toBe("https://example.org/tahlil");
      expect(pages(out)).toHaveLength(pages(seedList()).length);
    }
  });

  test("US-060-AC3: a page removed on the site is removed, with a group left empty by it", () => {
    const out = merged(seedList(), without("doa-of-nisfu-shaban"));
    expect(findNode(out, "res-doa-of-nisfu-shaban")).toBeUndefined();
    expect(findNode(out, "res-shaban")).toBeUndefined();
    expect(pages(out)).toHaveLength(pages(seedList()).length - 1);
  });

  test("US-060-AC4: only the seeded sections are read; learning guides, files, other sites and empty links are left out", () => {
    const html = after("tahlil", `${`<a class="rr-card" href="/s/x.pdf"><span class="rr-card-text">File</span></a>`}<a class="rr-card" href="https://example.org/x"><span class="rr-card-text">Other</span></a><a class="rr-card" href="#"><span class="rr-card-text">Empty</span></a><a class="rr-card" href="javascript:alert(1)"><span class="rr-card-text">Script</span></a>`);
    expect(html).not.toBe(HTML);
    expect(labels(merged(seedList(), html))).toEqual(labels(seedList()));
  });

  test("US-060-AC5: a page that no longer looks like the library changes nothing", () => {
    expect(merge(seedList(), "<html><body>We are updating</body></html>").status).toBe("refused");
    expect(merge(seedList(), HTML.replace('data-category="calendar"', 'data-category="x"')).status).toBe("refused");
    // Most of the known pages gone at once.
    const few = HTML.replace(/<a class="rr-card" href="\/(doa|azkar|wird)[\s\S]*?<\/a>/g, "");
    expect(merge(seedList(), few).status).toBe("refused");
  });

  test("US-060-AC6: opening Resources shows the saved list, reads the site and shows and saves what is new", async () => {
    const { mem } = await renderPagesShell({ pages: { [siteUrl(RAMADAN_LIST_ID)]: page(RAMADAN), [siteUrl(RAMADAN_INTENTIONS_ID)]: page(GEMS), [URL_OF]: page(after("tahlil", card("ratib", "Rātib"))) } });
    act(() => void fireEvent.click(document.querySelector('[data-rail-entry="resources"]')!));
    openTabId("res-guides");
    expect(document.querySelector('[data-node-id="res-tahlil"]')).not.toBeNull();
    await waitFor(() => expect(document.querySelector('[data-node-id="res-ratib"]')).not.toBeNull());
    await waitFor(() => expect(mem.files()["config.json"]).toContain("res-ratib"));
    expect(document.querySelector("[data-resources-stale]")).toBeNull();
  });

  test("US-060-AC6: with no internet the saved list stays and the view says so with its code", async () => {
    await renderPagesShell();
    act(() => void fireEvent.click(document.querySelector('[data-rail-entry="resources"]')!));
    await waitFor(() => expect(document.querySelector("[data-resources-stale]")?.textContent).toContain("RESOURCES-SYNC"));
    expect(onEachTab(() => Array.from(document.querySelectorAll(".list-row")))).toHaveLength(pages(seedList()).length);
  });

  test("US-060-AC7: Prepare for offline reads the site first, so a new page is saved too", async () => {
    const { mem } = await renderPagesShell({ pages: { [URL_OF]: page(after("tahlil", card("ratib", "Rātib"))) } });
    act(() => void fireEvent.click(document.querySelector('[data-rail="settings"]')!));
    openTabId("website");
    await waitFor(() => expect(document.querySelector("[data-offline-prepare]")).not.toBeNull());
    act(() => void fireEvent.click(document.querySelector("[data-offline-prepare]")!));
    await waitFor(() => expect(mem.fetchCalls().some((u) => u.includes("/ratib"))).toBe(true));
    expect(mem.fetchCalls()[0]).toBe(URL_OF);
  });
});
