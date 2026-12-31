// @vitest-environment jsdom
// Alfian, 31 December 2026: Resources and Settings in tabs, a Ramadan tab with the website's
// intentions, no Mawlid in Resources, sections for the madaih, and the spacing of the Quran view.
// The fixture is the text of https://www.revamp.sg/ramadan-gems as served on 31 December 2026.
import { describe, expect, test } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { migrate, normalize } from "../../src/config/migrate";
import { isMenu, type AppConfig, type MenuNode, type PageNode, type ResourceNode } from "../../src/config/schema";
import { CONFIG_VERSION, MADAIH_ID, RAMADAN_GROUP_ID, RAMADAN_INTENTIONS_ID, RAMADAN_LIST_ID, RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode, flattenTree } from "../../src/nav/model";
import { tabsOf } from "../../src/nav/tabs";
import { mergeLibrary } from "../../src/resources/merge";
import { parseSite } from "../../src/resources/parse";
import { sectionsFor } from "../../src/slides/sections";
import { orderedSettingsCards, settingsCards } from "../../src/settings/registry";
import { SETTINGS_TABS } from "../../src/settings/screen/strings";
import { DOA_JSON, jsonPage, read, renderPagesShell } from "./helpers/pages-shell";

const GEMS = read("tests/fixtures/revamp/ramadan-gems-index.html");
const menu = (c: AppConfig, id: string) => findNode(c.resources, id) as MenuNode;
const list = (c = seedConfig()) => menu(c, RESOURCES_LIST_ID);
const TABS = ["Du'ā`", "Ażkār & Wird", "Intentions", "Istighfār", "Other Recitations & Guides", "Muḥarram", "Sha'bān", "Ramaḍān", "Żulḥijjah"];
const INTENTIONS = [
  "The Intentions for Ramadan by Habib Abu Bakar Al-Adni",
  "The Intentions for Ramadan by Habib Umar Bin Hafiz",
  "The Intentions for Ramadan by Habib Ali Al-Jifri",
  "The Intentions for After Ramadan by Habib Umar Bin Hafiz",
];

const click = (selector: string) => act(() => void fireEvent.click(document.querySelector(selector)!));
const tabs = () => Array.from(document.querySelectorAll('.outlet [role="tab"]'));
const selected = () => tabs().filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.textContent);
const rows = () => Array.from(document.querySelectorAll(".outlet .list-row")).map((r) => r.getAttribute("data-label"));

describe("US-064 Resources in tabs", () => {
  test("US-064-AC1: Resources shows one tab per group, in list order, and only the open tab's items", async () => {
    await renderPagesShell();
    click('[data-rail-entry="resources"]');
    expect(tabs().map((t) => t.textContent)).toEqual(TABS);
    expect(selected()).toEqual([TABS[0]]);
    expect(rows()).toEqual(menu(seedConfig(), "res-dua").children.map((n) => n.label));
    click('[data-tab="res-azkar-wird"]');
    expect(selected()).toEqual(["Ażkār & Wird"]);
    expect(rows()).toEqual(menu(seedConfig(), "res-azkar-wird").children.map((n) => n.label));
  });

  test("US-064-AC2: Back from an item returns to the tab it was opened from; the rail opens the first tab", async () => {
    const item = menu(seedConfig(), "res-zulhijjah").children[0] as PageNode;
    await renderPagesShell({ pages: jsonPage(item.url, DOA_JSON) });
    click('[data-rail-entry="resources"]');
    click('[data-tab="res-zulhijjah"]');
    click(`[data-node-id="${item.id}"].list-row`);
    await waitFor(() => expect(document.querySelector("[data-page-state]")).not.toBeNull());
    click(".topbar__back");
    expect(selected()).toEqual(["Żulḥijjah"]);
    click('[data-rail-entry="resources"]');
    expect(selected()).toEqual([TABS[0]]);
  });

  test("US-064-AC3: items directly in a section, or in the list itself, get a tab of their own; none is hidden", () => {
    const mine = list();
    const item = (id: string): ResourceNode => ({ id, label: id, type: "page", url: "https://example.org/", render: "auto" });
    mine.children.push(item("loose"));
    (findNode(mine, "res-seasons") as MenuNode).children.unshift(item("direct"));
    mine.children.push({ id: "flat", label: "Flat", type: "menu", children: [item("flat-1")] });
    const out = tabsOf(mine);
    expect(out[0]).toMatchObject({ id: RESOURCES_LIST_ID, nodes: [{ id: "loose" }] });
    expect(out.find((t) => t.id === "res-seasons")!.nodes.map((n) => n.id)).toEqual(["direct"]);
    expect(out.find((t) => t.id === "flat")!.nodes.map((n) => n.id)).toEqual(["flat-1"]);
    const leaves = (nodes: ResourceNode[]): string[] => nodes.flatMap((n) => (isMenu(n) ? leaves(n.children) : [n.id]));
    expect(out.flatMap((t) => leaves(t.nodes)).sort()).toEqual(leaves(mine.children).sort());
  });

  test("US-064-AC4: Mawlid is not in Resources, in the seed or after reading the site", () => {
    expect(findNode(list(), "res-mawlid")).toBeUndefined();
    expect(flattenTree(list()).some(({ node }) => String(node.url).endsWith("/ad-diya-ul-lami"))).toBe(false);
    const html = read("tests/fixtures/revamp/resources-library.html");
    const merged = mergeLibrary(list(), parseSite(html, list().site!));
    expect(merged.status === "ok" && merged.list.children.map((c) => c.id)).toEqual(["res-dua-azkar", "res-seasons"]);
  });
});

describe("US-062 the Ramadan tab", () => {
  test("US-062-AC4: the Ramadan tab holds Ramadan Gems, the website's four intentions and the qasidahs", async () => {
    await renderPagesShell();
    click('[data-rail-entry="resources"]');
    click(`[data-tab="${RAMADAN_GROUP_ID}"]`);
    expect(rows().slice(0, 5)).toEqual(["Ramaḍān Gems", ...INTENTIONS]);
    expect(Array.from(document.querySelectorAll(".outlet [data-group-title]")).map((h) => h.textContent)).toEqual(["Intentions for Ramaḍān", "Qasidahs for Ramaḍān"]);
  });

  test("US-062-AC5: the intentions follow the Intentions heading of the Ramadan Gems page; the real page changes nothing", () => {
    const seeded = menu(seedConfig(), RAMADAN_INTENTIONS_ID);
    const parsed = parseSite(GEMS, seeded.site!);
    expect(parsed.map((s) => s.category)).toEqual(["Intentions", "Doa", "Qasaid Ramadaniyyah"]);
    const same = mergeLibrary(seeded, parsed);
    expect(same.status === "ok" && same.list.children).toEqual(seeded.children);
    const more = GEMS.replace('<p style="text-align:center;white-space:pre-wrap;" class=""><a href="/intentions-after-ramadan"', '<p><a href="/new-intention">New intention</a></p>$&');
    expect(more).not.toBe(GEMS);
    const out = mergeLibrary(seeded, parseSite(more, seeded.site!));
    expect(out.status === "ok" && out.list.children.map((c) => c.label)).toEqual([...INTENTIONS.slice(0, 3), "New intention", INTENTIONS[3]]);
    expect(mergeLibrary(seeded, parseSite(GEMS.replace(">Intentions<", ">Other<"), seeded.site!)).status).toBe("refused");
  });
});

/** The Resources list as version 6 (0.8.0) shipped it. */
function version6(): AppConfig {
  const c = seedConfig();
  c.configVersion = 6;
  const res = list(c);
  const page = { id: "res-ad-diya-ul-lami", label: "Mawlid Ad-Ḍiyā`ul-Lāmi'", type: "page", url: "https://www.revamp.sg/ad-diya-ul-lami", render: "auto" };
  res.children.splice(1, 0, { id: "res-mawlid", label: "Mawlid", type: "menu", children: [page] } as MenuNode);
  res.site!.sections.splice(1, 0, { category: "mawlid", id: "res-mawlid" });
  const seasons = findNode(res, "res-seasons") as MenuNode;
  const ramadan = findNode(res, RAMADAN_GROUP_ID) as MenuNode;
  const qasaid = findNode(res, RAMADAN_LIST_ID)!;
  ramadan.children = ramadan.children.filter((n) => !isMenu(n));
  seasons.children.splice(seasons.children.indexOf(ramadan) + 1, 0, qasaid);
  c.slides.sections = Object.fromEntries(Object.entries(c.slides.sections).filter(([url]) => !url.endsWith("/madaih")));
  return c;
}
const upgrade = (c: AppConfig) => normalize(migrate(structuredClone(c) as unknown as Record<string, unknown>));

describe("US-064-AC5 installed laptops", () => {
  test("US-064-AC5: a version 6 file gets the new Resources list and the madaih sections, and keeps every edit", () => {
    expect(upgrade(version6())).toEqual(seedConfig());
    expect(upgrade(version6()).configVersion).toBe(CONFIG_VERSION);
    const mine = version6();
    findNode(mine.resources, "ram-muwadda-sg")!.label = "Mine";
    findNode(mine.resources, "res-tahlil")!.label = "Mine too";
    const out = upgrade(mine);
    expect(findNode(menu(out, RAMADAN_GROUP_ID), "ram-muwadda-sg")!.label).toBe("Mine");
    expect(findNode(out.resources, "res-tahlil")!.label).toBe("Mine too");
  });

  test("US-064-AC5: a file without the Ramadan group, the list, or a usable tree is left as it is", () => {
    const gone = version6();
    const seasons = menu(gone, "res-seasons");
    seasons.children = seasons.children.filter((n) => n.id !== RAMADAN_GROUP_ID);
    const out = upgrade(gone);
    expect(menu(out, "res-seasons").children.map((n) => n.id)).toContain(RAMADAN_LIST_ID);
    for (const raw of [{ configVersion: 6 }, { configVersion: 6, resources: 3 }, { configVersion: 6, resources: { type: "menu", id: "home", children: [null] } }])
      expect(normalize(migrate(structuredClone(raw) as Record<string, unknown>)).configVersion).toBe(CONFIG_VERSION);
  });
});

test("US-058-AC8: the madaih has its five parts as sections, each at the slide that carries its title", () => {
  const url = (findNode(seedConfig().resources, MADAIH_ID) as PageNode).url;
  expect(sectionsFor(seedConfig().slides.sections, url, 82)).toEqual([
    { label: "Madā'iḥ", index: 0 },
    { label: "Witriyyah", index: 5 },
    { label: "Fazzāziyyah", index: 54 },
    { label: "Qawāfī", index: 63 },
    { label: "Yā Khoyro Man Dufinat", index: 74 },
  ]);
});

describe("US-063-AC1 Settings in tabs", () => {
  test("US-063-AC1: Settings has a tab per subject, opens on the first, and every card is on exactly one tab", async () => {
    await renderPagesShell();
    click('[data-rail="settings"]');
    expect(tabs().map((t) => t.textContent)).toEqual(["Display", "Tablets", "Slide PDFs", "Resource links", "Website", "About"]);
    expect(selected()).toEqual(["Display"]);
    const shown = () => Array.from(document.querySelectorAll("[data-settings-card]")).map((c) => c.getAttribute("data-settings-card"));
    expect(shown()).toEqual(["display"]);
    click('[data-tab="website"]');
    expect(shown()).toEqual(["website", "offline"]);
    const all = SETTINGS_TABS.flatMap((t) => orderedSettingsCards(t.id).map((c) => c.id));
    expect([...all].sort()).toEqual(settingsCards.map((c) => c.id).sort());
    for (const t of SETTINGS_TABS) expect(orderedSettingsCards(t.id).length, t.id).toBeGreaterThan(0);
  });

  test("US-063-AC5: a PDF item with no PDF chosen opens Settings on Slide PDFs", async () => {
    await renderPagesShell();
    click('[data-node-id="revamp"], .logo-tile[data-programme="revamp"]');
    click('[data-node-id="remind"]');
    await waitFor(() => expect(document.querySelector(".pdf-view__settings")).not.toBeNull());
    click(".pdf-view__settings");
    expect(selected()).toEqual(["Slide PDFs"]);
    expect(document.querySelector('[data-card="pdf"]')).not.toBeNull();
  });
});
