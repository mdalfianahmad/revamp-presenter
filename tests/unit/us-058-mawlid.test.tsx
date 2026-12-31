// @vitest-environment jsdom
// US-058: the Mawlid rail entry (Alfian's request, 30 December 2026), and the sections of a PDF
// read from its bookmarks. pdf.js is the session 5 fake; real bookmarks: tests/browser/us-058-rail-menus.spec.ts.
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { migrate, normalize } from "../../src/config/migrate";
import type { AppConfig, MenuNode } from "../../src/config/schema";
import { MAWLID_MENU_ID, RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode } from "../../src/nav/model";
import { PACKAGED_PDFS } from "../../src/pdf/packaged";
import { fakePdf } from "./helpers/fake-pdf";
import { renderPdfShell } from "./helpers/pdf-shell";
import { renderShell } from "./helpers/render-shell";
import { openTabId } from "./helpers/tabs";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const FASALS = [
  { label: "Al-Fatihah", slide: 1 },
  { label: "Fasal 1", slide: 3 },
  { label: "Fasal 2", slide: 6 },
];
const open = () => act(() => void fireEvent.click(document.querySelector('[data-rail-entry="mawlid"]')!));
const tiles = () => Array.from(document.querySelectorAll(".outlet .hub-tile"), (t) => t.getAttribute("data-label"));
const crumbs = () => Array.from(document.querySelectorAll("[data-crumb]"), (c) => c.textContent);
const sections = () => Array.from(document.querySelectorAll("[data-slide-section]"), (s) => s.textContent);
const tile = (label: string) => act(() => void fireEvent.click(document.querySelector(`.outlet .hub-tile[data-label="${label}"]`)!));
const slot = (outline?: typeof FASALS) => ({ "hadrah-basaudan": { file: "hadrah-basaudan-1.pdf", bytes: fakePdf(8, { outline }) } });

describe("US-058 Mawlid menu", () => {
  test("US-058-AC1: the rail Mawlid entry opens a hub with Dhiya ul Lami, Hadrah Basaudan and the Ramadan madaih", async () => {
    await renderShell();
    open();
    expect(tiles()).toEqual(["Dhiya ul Lami", "Hadrah Basaudan", "Madā'iḥ Ramaḍāniyyah"]);
    expect(crumbs()).toEqual(["Home", "Mawlid"]);
  });

  test("US-058-AC2: Dhiya ul Lami opens the page whose fasal sections are already seeded", () => {
    const c = seedConfig();
    const [dhiya] = (findNode(c.resources, MAWLID_MENU_ID) as MenuNode).children;
    expect(c.slides.sections[dhiya.url as string].map((s) => s.label)).toContain("Fasal 4");
  });

  const packed = (outline?: typeof FASALS) => ({ bundled: { [PACKAGED_PDFS["hadrah-basaudan"]]: fakePdf(8, { outline }) } });

  test("US-058-AC3: with nothing chosen, Hadrah Basaudan opens the PDF packed with the app, and Settings says so", async () => {
    const { mem } = await renderPdfShell({}, packed(FASALS));
    open();
    tile("Hadrah Basaudan");
    await waitFor(() => expect(sections()).toEqual(["Al-Fatihah", "Fasal 1", "Fasal 2"]));
    expect(document.querySelector("[data-slide-counter]")!.textContent).toBe("1 / 8");
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>("[data-send-to-screen] button")!.disabled).toBe(false));
    act(() => void fireEvent.click(document.querySelector("[data-send-to-screen] button")!));
    await waitFor(() => expect(mem.snapshot()).toMatchObject({ live: { kind: "pdf", payload: { slot: "hadrah-basaudan", pageCount: 8 } } }));
    act(() => void fireEvent.click(document.querySelector('[data-rail="settings"]')!));
    openTabId("pdfs");
    const row = document.querySelector('[data-pdf-slot="hadrah-basaudan"]')!;
    expect(row.querySelector("[data-pdf-slot-label]")!.textContent).toBe("Hadrah Basaudan");
    expect(row.querySelector("[data-pdf-slot-file]")!.textContent).toBe("Comes with the app");
    expect(document.querySelector('[data-pdf-slot="remind"] [data-pdf-slot-file]')!.textContent).toBe("[choose .pdf]");
  });

  test("US-058-AC3: a PDF chosen in Settings is used in place of the packed one", async () => {
    await renderPdfShell({ "hadrah-basaudan": { file: "hadrah-basaudan-1.pdf", bytes: fakePdf(3) } }, packed(FASALS));
    open();
    tile("Hadrah Basaudan");
    await waitFor(() => expect(document.querySelector("[data-slide-counter]")?.textContent).toBe("1 / 3"));
  });

  test("US-058-AC3: a packed PDF that cannot be read says so, with Send unavailable", async () => {
    const { mem } = await renderPdfShell({}, { bundled: {} });
    open();
    tile("Hadrah Basaudan");
    await waitFor(() => expect(document.querySelector("[data-pdf-error]")?.textContent).toContain("Code PDF-MISSING"));
    expect(mem.logLines().some((l) => l.includes("PDF-MISSING"))).toBe(true);
  });

  test("US-058-AC4: the PDF's bookmarks become its section buttons, and a section goes to its first page", async () => {
    await renderPdfShell(slot(FASALS));
    open();
    tile("Hadrah Basaudan");
    await waitFor(() => expect(sections()).toEqual(["Al-Fatihah", "Fasal 1", "Fasal 2"]));
    act(() => void fireEvent.click(document.querySelectorAll("[data-slide-section]")[2]));
    expect(document.querySelector("[data-slide-counter]")!.textContent).toBe("6 / 8");
  });

  test("US-058-AC4: no bookmarks, one bookmark, or more than the limit: no section buttons", async () => {
    for (const outline of [undefined, FASALS.slice(0, 1), Array.from({ length: 41 }, (_, i) => ({ label: `S${i}`, slide: i + 1 }))]) {
      const { unmount } = await renderPdfShell({ "hadrah-basaudan": { file: "hadrah-basaudan-1.pdf", bytes: fakePdf(60, { outline }) } });
      open();
      tile("Hadrah Basaudan");
      await waitFor(() => expect(document.querySelector("[data-slide-counter]")).not.toBeNull());
      expect(sections()).toEqual([]);
      unmount();
    }
  });

  test("US-058-AC5: sections written in the settings file are used in place of the bookmarks", async () => {
    await renderPdfShell(slot(FASALS), { edit: (c) => void (c.slides.sections["pdf:hadrah-basaudan"] = [{ label: "Mine", slide: 2 }]) });
    open();
    tile("Hadrah Basaudan");
    await waitFor(() => expect(sections()).toEqual(["Mine"]));
  });

  test("US-058-AC6: a version 4 settings file gets the new entries, the Mawlid menu and the site link; the host's own values stay", () => {
    const old = JSON.parse(JSON.stringify(seedConfig())) as AppConfig;
    old.configVersion = 4;
    old.rail.entries = [{ view: "qasidah", label: "My qasidah" }];
    old.resources.children = old.resources.children.filter((n) => n.id !== MAWLID_MENU_ID);
    old.resources.children[0].label = "Mine";
    delete (findNode(old.resources, RESOURCES_LIST_ID) as MenuNode).site;
    delete (old.pdf as { added?: unknown }).added;
    const c = normalize(migrate(old as unknown as Record<string, unknown>));
    expect(c.rail.entries).toEqual([{ view: "qasidah", label: "My qasidah" }, { view: "mawlid", label: "Mawlid" }, { view: "pdfs", label: "PDFs" }]);
    expect(c.resources.children[0].label).toBe("Mine");
    expect(findNode(c.resources, MAWLID_MENU_ID)).toEqual(findNode(seedConfig().resources, MAWLID_MENU_ID));
    expect((findNode(c.resources, RESOURCES_LIST_ID) as MenuNode).site).toEqual((findNode(seedConfig().resources, RESOURCES_LIST_ID) as MenuNode).site);
    expect(c.pdf.added).toEqual([]);
  });

  test("US-058-AC6: a damaged version 4 settings file is still opened", () => {
    for (const raw of [{ configVersion: 4 }, { configVersion: 4, rail: null, resources: 3 }, { configVersion: 4, rail: { entries: "x" }, resources: { type: "menu", id: "home", children: [null] } }])
      expect(() => migrate(raw as Record<string, unknown>)).not.toThrow();
  });
});
