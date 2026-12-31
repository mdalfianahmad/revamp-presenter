// @vitest-environment jsdom
// US-061, US-062, US-063 (Alfian's request, 31 December 2026): the qasidahs the bundled PDF lacks and
// the Ramadan qasidahs come from revamp.sg, and Settings has a tab with a button that reads the site.
// Fixtures: the lists of the real pages /qasaid and /ramadhan-qasaid, as served on 31 December 2026.
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { migrate, normalize } from "../../src/config/migrate";
import { isMenu, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { CONFIG_VERSION, MADAIH_ID, MAWLID_MENU_ID, QASIDAH_LIST_ID, RAMADAN_GROUP_ID, RAMADAN_INTENTIONS_ID, RAMADAN_LIST_ID, RESOURCES_LIST_ID, seedConfig, seedResources } from "../../src/config/seed";
import { findNode, flattenTree } from "../../src/nav/model";
import { pageTargets } from "../../src/offline/controller";
import index from "../../src/qasidah/qasidah-index.json";
import { mergeLibrary } from "../../src/resources/merge";
import { parseSite } from "../../src/resources/parse";
import { jsonPage, read, renderPagesShell, TEXT_ONLY_JSON, DOA_JSON } from "./helpers/pages-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const LIBRARY = read("tests/fixtures/revamp/resources-library.html");
const QASAID = read("tests/fixtures/revamp/qasaid-list.html");
const RAMADAN = read("tests/fixtures/revamp/ramadhan-qasaid-list.html");
const GEMS = read("tests/fixtures/revamp/ramadan-gems-index.html");
const list = (id: string, root: ResourceNode = seedResources()) => findNode(root, id) as MenuNode;
const urlOf = (id: string) => list(id).site!.url;
const labels = (n: MenuNode) => n.children.map((c) => c.label);
const merge = (node: MenuNode, html: string) => mergeLibrary(node, parseSite(html, node.site!));
const merged = (node: MenuNode, html: string): MenuNode => {
  const r = merge(node, html);
  if (r.status !== "ok") throw new Error(r.status);
  return r.list;
};
const link = (slug: string, label: string) => `<p><a href="/${slug}" target="_blank">${label}</a></p>`;
const addLink = (html: string, slug: string, label: string) => html.replace(/(<p [^>]*><a href="\/muwadda-sg")/, `${link(slug, label)}$1`);
const page = (body: string) => ({ status: 200, contentType: "text/html", body });
const site = (over: Partial<Record<"library" | "qasaid" | "ramadan", string>> = {}) => ({
  [urlOf(RESOURCES_LIST_ID)]: page(over.library ?? LIBRARY),
  [urlOf(QASIDAH_LIST_ID)]: page(over.qasaid ?? QASAID),
  [urlOf(RAMADAN_LIST_ID)]: page(over.ramadan ?? RAMADAN),
  [urlOf(RAMADAN_INTENTIONS_ID)]: page(GEMS),
});
const click = (selector: string) => {
  const el = document.querySelector(selector);
  expect(el, selector).not.toBeNull();
  act(() => void fireEvent.click(el!));
};
const siteTiles = () => Array.from(document.querySelectorAll("[data-qasidah-page]"));
const names = () => siteTiles().map((t) => t.querySelector("[data-qasidah-transliteration]")!.textContent);
const state = () => document.querySelector("[data-page-state]")?.getAttribute("data-page-state");

const MISSING = [
  "Al-I‘tiraf",
  "Layalil Qadri ‘Udi Fi Su’udi",
  "Marhaban Ya Shahra Ramadan",
  "Muwadda’ Muwadda’ Ya Ramadan (Tarim version)",
  "Muwadda’ Muwadda’ Ya Ramadan (Singapore version)",
  "Ya Tawwab Tub ‘Alayna",
  "Yallah Lana Bil Qabul",
];

describe("US-061 Qasidahs from the website", () => {
  test("US-061-AC1: the seven qasidahs the bundled PDF lacks are seeded, and are exactly what the real page gives", () => {
    expect(labels(list(QASIDAH_LIST_ID))).toEqual(MISSING);
    expect(merged(list(QASIDAH_LIST_ID), QASAID).children).toEqual(list(QASIDAH_LIST_ID).children);
  });

  test("US-061-AC1: the grid shows them after the bundled qasidahs, tagged, and the search finds them", async () => {
    await renderPagesShell({ pages: site() });
    click('[data-rail-entry="qasidah"]');
    expect(names()).toEqual(MISSING);
    const all = Array.from(document.querySelectorAll("[data-qasidah-grid] .qasidah-tile"));
    expect(all).toHaveLength(index.entries.length + MISSING.length);
    expect(all.indexOf(siteTiles()[0])).toBe(index.entries.length);
    expect(siteTiles()[0].querySelector("[data-qasidah-tag]")!.textContent).toBe("Website");
    act(() => void fireEvent.change(document.querySelector("[data-qasidah-search]")!, { target: { value: "al i'tiraf" } }));
    expect(names()).toEqual(["Al-I‘tiraf"]);
    expect(document.querySelectorAll("[data-qasidah-id]")).toHaveLength(0);
    expect(document.querySelector("[data-qasidah-no-match]")).toBeNull();
  });

  test("US-061-AC2: one with slides opens as slides, one without opens as text", async () => {
    const [itiraf] = list(QASIDAH_LIST_ID).children as PageNode[];
    const tarim = (list(QASIDAH_LIST_ID).children as PageNode[]).find((n) => n.label.includes("Tarim"))!;
    await renderPagesShell({ pages: { ...site(), ...jsonPage(itiraf.url, DOA_JSON), ...jsonPage(tarim.url, TEXT_ONLY_JSON) } });
    click('[data-rail-entry="qasidah"]');
    click(`[data-qasidah-page="${itiraf.id}"]`);
    await waitFor(() => expect(state()).toBe("slides"));
    expect(Array.from(document.querySelectorAll("[data-crumb]"), (c) => c.textContent)).toEqual(["Home", "Qasidah", itiraf.label]);
    click('[data-rail-entry="qasidah"]');
    click(`[data-qasidah-page="${tarim.id}"]`);
    await waitFor(() => expect(state()).toBe("text"));
  });

  test("US-061-AC3: opening Qasidah reads the site: a new qasidah appears and is saved; those in the PDF are not repeated", async () => {
    const { mem } = await renderPagesShell({ pages: site({ qasaid: addLink(QASAID, "qasidah-new", "New One") }) });
    click('[data-rail-entry="qasidah"]');
    await waitFor(() => expect(names()).toContain("New One"));
    expect(names()).toHaveLength(MISSING.length + 1);
    await waitFor(() => expect(mem.files()["config.json"]).toContain("qasidah-new"));
    expect(document.querySelector("[data-qasidah-stale]")).toBeNull();
  });

  test("US-061-AC3: with no internet the saved ones stay and the view says so with its code", async () => {
    await renderPagesShell();
    click('[data-rail-entry="qasidah"]');
    await waitFor(() => expect(document.querySelector("[data-qasidah-stale]")?.textContent).toContain("RESOURCES-SYNC"));
    expect(names()).toEqual(MISSING);
  });

  test("US-061-AC4: a qasidah a later release's PDF holds leaves the list, though the saved file does not exclude it", () => {
    const saved = list(QASIDAH_LIST_ID);
    const inPdf = saved.site!.exclude.find((u) => u.endsWith("/qasidah-qamarun"))!;
    saved.site!.exclude = saved.site!.exclude.filter((u) => u !== inPdf);
    saved.children.push({ id: "old", label: "Qamarun", type: "page", url: inPdf, render: "auto" });
    saved.site!.known = Object.fromEntries((saved.children as PageNode[]).map((c) => [c.url, c.label]));
    expect(labels(merged(saved, QASAID))).toEqual(MISSING);
  });

  test("US-061-AC4: most of the list moving into the PDF at once is not taken for a broken page", () => {
    const saved = list(QASIDAH_LIST_ID);
    const pdf = seedResources();
    saved.site!.known = Object.fromEntries((list(QASIDAH_LIST_ID, pdf).children as PageNode[]).map((c) => [c.url, c.label]));
    saved.site!.exclude.push(...(saved.children as PageNode[]).map((c) => c.url));
    expect(labels(merged(saved, QASAID))).toEqual([]);
  });

  test("US-061-AC5: a page without its list changes nothing", () => {
    expect(merge(list(QASIDAH_LIST_ID), "<html><body><main><a href='/recharge'>x</a></main></body></html>").status).toBe("refused");
  });

  test("US-061-AC6: Prepare for offline takes them too", () => {
    const urls = pageTargets(seedResources()).map((t) => t.url);
    for (const n of list(QASIDAH_LIST_ID).children as PageNode[]) expect(urls).toContain(n.url);
  });
});

describe("US-062 Ramadan qasidahs in Resources", () => {
  test("US-062-AC1: Resources, Islamic Seasons has a Ramaḍān group whose last part is the site's eight Ramadan qasidahs", async () => {
    expect(list(RAMADAN_GROUP_ID).children.map((c) => c.id)).toEqual(["res-ramadan-gems", RAMADAN_INTENTIONS_ID, RAMADAN_LIST_ID]);
    expect(list(RAMADAN_LIST_ID).children).toHaveLength(8);
    expect(merged(list(RAMADAN_LIST_ID), RAMADAN).children).toEqual(list(RAMADAN_LIST_ID).children);
    await renderPagesShell({ pages: site() });
    click('[data-rail-entry="resources"]');
    click(`[data-tab="${RAMADAN_GROUP_ID}"]`);
    const group = document.querySelector(`[data-list-group="${RAMADAN_LIST_ID}"]`)!;
    expect(Array.from(group.querySelectorAll(".list-row"), (r) => r.getAttribute("data-label"))).toEqual(labels(list(RAMADAN_LIST_ID)));
  });

  test("US-062-AC2: reading the Resources page leaves the Ramadan group alone, on the first read and after", () => {
    const once = merged(list(RESOURCES_LIST_ID), LIBRARY);
    expect(once.children).toEqual(list(RESOURCES_LIST_ID).children);
    expect(merged(once, LIBRARY).children).toEqual(once.children);
  });

  test("US-062-AC3: opening Resources reads the Ramadan page too; a new one appears in its group", async () => {
    await renderPagesShell({ pages: site({ ramadan: addLink(RAMADAN, "qasidah-new", "New One") }) });
    click('[data-rail-entry="resources"]');
    click(`[data-tab="${RAMADAN_GROUP_ID}"]`);
    await waitFor(() => expect(document.querySelector(`[data-list-group="${RAMADAN_LIST_ID}"] [data-label="New One"]`)).not.toBeNull());
    expect(document.querySelector("[data-resources-stale]")).toBeNull();
  });
});

describe("US-061 and US-062 on installed laptops", () => {
  const old = () => {
    const c = structuredClone(seedConfig()) as unknown as Record<string, unknown>;
    c.configVersion = 5;
    const root = c.resources as MenuNode;
    root.children = root.children.filter((n) => n.id !== QASIDAH_LIST_ID);
    const seasons = list("res-seasons", root);
    const ramadan = list(RAMADAN_GROUP_ID, seasons);
    ramadan.children = ramadan.children.filter((n) => !isMenu(n));
    list("res-tahlil", root).label = "My name";
    const mawlid = list(MAWLID_MENU_ID, root);
    mawlid.children = mawlid.children.filter((n) => n.id !== MADAIH_ID);
    return c;
  };

  test("US-061-AC7: a version 5 file gains both lists and the madaih in their places and keeps every edit", () => {
    const c = normalize(migrate(old()));
    expect(c.configVersion).toBe(CONFIG_VERSION);
    const want = seedConfig();
    findNode(want.resources, "res-tahlil")!.label = "My name";
    expect(c).toEqual(want);
    expect(migrate(structuredClone(c) as unknown as Record<string, unknown>)).toEqual(c);
  });

  test("US-061-AC7: damaged or edited files do not stop the start, and an id already there is not repeated", () => {
    for (const raw of [{ configVersion: 5 }, { configVersion: 5, resources: 3 }, { configVersion: 5, resources: { children: [null, 1, { id: "x", children: "y" }] } }]) {
      expect(() => normalize(migrate(structuredClone(raw) as Record<string, unknown>))).not.toThrow();
    }
    const c = old();
    const res = list(RESOURCES_LIST_ID, c.resources as MenuNode);
    res.children = res.children.filter((n) => n.id !== "res-seasons");
    const up = normalize(migrate(c));
    expect(list(RESOURCES_LIST_ID, up.resources).children.map((n) => n.id)).toContain(RAMADAN_LIST_ID);
    const ids = flattenTree(up.resources).map((x) => x.node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("US-058-AC7: the madaih are not added again where their page is already in the Mawlid menu, nor to a menu that was removed", () => {
    const c = old();
    const mawlid = list(MAWLID_MENU_ID, c.resources as MenuNode);
    mawlid.children.push({ id: "mine", label: "Mine", type: "page", url: (findNode(seedResources(), MADAIH_ID) as PageNode).url });
    expect(findNode(normalize(migrate(structuredClone(c))).resources, MADAIH_ID)).toBeUndefined();
    const root = c.resources as MenuNode;
    root.children = root.children.filter((n) => n.id !== MAWLID_MENU_ID);
    expect(findNode(normalize(migrate(c)).resources, MADAIH_ID)).toBeUndefined();
  });

  test("US-061-AC7: a new page's id is not used elsewhere in the tree", () => {
    const root = seedResources();
    const html = addLink(QASAID, "tahlil", "Tahlil");
    Object.assign(list(QASIDAH_LIST_ID, root), merged(list(QASIDAH_LIST_ID, root), html));
    const ids = flattenTree(root).map((x) => x.node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(flattenTree(root).filter((x) => isMenu(x.node) && x.node.site)).toHaveLength(4);
  });
});

describe("US-063 Update from the website", () => {
  const openTab = async () => {
    click('[data-rail="settings"]');
    click('[data-tab="website"]');
    await waitFor(() => expect(document.querySelector("[data-website-update]")).not.toBeNull());
  };
  const report = () => document.querySelector("[data-website-result]")?.textContent ?? "";

  test("US-063-AC1: Settings opens on its cards; the website tab shows the update card and Prepare for offline", async () => {
    await renderPagesShell({ pages: site() });
    click('[data-rail="settings"]');
    expect(document.querySelector('[data-tab="display"]')!.getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector('[data-settings-card="display"]')).not.toBeNull();
    expect(document.querySelector("[data-website-update]")).toBeNull();
    click('[data-tab="website"]');
    expect(document.querySelector('[data-tab="website"]')!.getAttribute("aria-selected")).toBe("true");
    expect(Array.from(document.querySelectorAll("[data-settings-card]"), (c) => c.getAttribute("data-settings-card"))).toEqual(["website", "offline"]);
  });

  test("US-063-AC2: the button reads every followed page, saves what changed and lists it by name", async () => {
    const library = LIBRARY.replace("Tahlīl</span>", "Tahlīl (new)</span>").replace(/<a class="rr-card"\s+href="\/doa-nasiri"[\s\S]*?<\/a>/, "");
    const { mem } = await renderPagesShell({ pages: site({ library, qasaid: addLink(QASAID, "qasidah-new", "New One") }) });
    await openTab();
    expect(mem.fetchCalls()).toEqual([]);
    click("[data-website-update]");
    await waitFor(() => expect(report()).toContain("New One"));
    const changes = (kind: string) => Array.from(document.querySelectorAll(`[data-website-change="${kind}"]`), (e) => e.textContent);
    expect(changes("added")).toEqual(["New One"]);
    expect(changes("renamed")).toEqual(["Tahlīl (new)"]);
    expect(changes("removed")).toEqual(["Du'ā` Nāṣirī — Prayer of the Oppressed"]);
    await waitFor(() => expect(mem.files()["config.json"]).toContain("qasidah-new"));
    expect(new Set(mem.fetchCalls())).toEqual(new Set(Object.keys(site())));
    click("[data-website-update]");
    await waitFor(() => expect(report()).toContain("Nothing new"));
  });

  test("US-063-AC3: a page that cannot be read is named with its code; the others are still updated", async () => {
    const pages = site({ qasaid: addLink(QASAID, "qasidah-new", "New One") }) as Record<string, ReturnType<typeof page>>;
    delete pages[urlOf(RAMADAN_LIST_ID)];
    await renderPagesShell({ pages });
    await openTab();
    click("[data-website-update]");
    await waitFor(() => expect(report()).toContain("New One"));
    const failed = Array.from(document.querySelectorAll("[data-website-failed]"), (e) => e.textContent!);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toContain(list(RAMADAN_LIST_ID).label);
    expect(failed[0]).toContain("RESOURCES-SYNC");
    expect(report()).not.toContain("Nothing new");
  });

  test("US-063-AC4: the button is off while reading and when the settings are read-only", async () => {
    await renderPagesShell({ pages: site(), edit: (c) => void (c.configVersion = 9999) });
    await openTab();
    expect(document.querySelector<HTMLButtonElement>("[data-website-update]")!.disabled).toBe(true);
  });

  test("US-063-AC4: a second press while reading does nothing", async () => {
    const { mem } = await renderPagesShell({ pages: site() });
    await openTab();
    const button = document.querySelector<HTMLButtonElement>("[data-website-update]")!;
    act(() => void fireEvent.click(button));
    expect(button.disabled).toBe(true);
    act(() => void fireEvent.click(button));
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(mem.fetchCalls()).toHaveLength(4);
  });
});
