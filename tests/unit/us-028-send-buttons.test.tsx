// @vitest-environment jsdom
// US-028-AC1 on the shipped host shell: every screen the app can show is visited (every node of the
// config tree from Home, plus the rail's Quran, Sunnah and Settings), and every registered route
// must be among them. Content views carry "Send to screen"; Home, hubs, lists and Settings do not.
import { describe, expect, test } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { routes } from "../../src/app/routes";
import { isMenu, type MenuNode, type ResourceNode } from "../../src/config/schema";
import { MAWLID_MENU_ID, QASIDAH_LIST_ID, RESOURCES_LIST_ID } from "../../src/config/seed";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { DOA_JSON, jsonPage, pageNode, renderPagesShell, TEXT_ONLY_JSON } from "./helpers/pages-shell";
import { findOnTabs } from "./helpers/tabs";

const SLIDES_URL = "https://www.example.test/slides";
const TEXT_URL = "https://www.example.test/text";

/** PRD US-028-AC1: the content views (slides and text are both `page`) and the screens without Send. */
const CONTENT = ["page", "pdf", "quran", "sunnah"];
const NO_SEND = ["home", "hub", "list", "settings"];
/**
 * Session 17 (Alfian's request, 4 December 2026): the rail entries below Sunnah. The Qasidah grid is
 * a menu of buttons, like a hub. Session 19 (Alfian's request, 5 December 2026; ruling F, named in
 * the PR): Resources is no longer an embedded site but a list (was in CONTENT_S17), and lists have
 * no Send (PRD US-028-AC1).
 */
const CONTENT_S17: string[] = [];
/** US-058 and US-059: Mawlid is a hub and PDFs a grid of buttons; what they open has Send. */
const NO_SEND_S17 = ["resources", "qasidah", "mawlid", "pdfs"];

const RAIL_MENUS: Record<string, string> = { [RESOURCES_LIST_ID]: "resources", [MAWLID_MENU_ID]: "mawlid", [QASIDAH_LIST_ID]: "qasidah" };

const view = () => document.querySelector("[data-view]");
const viewName = () => view()?.getAttribute("data-view") ?? null;
const pageState = () => document.querySelector("[data-page-state]")?.getAttribute("data-page-state") ?? null;
const sendButtons = () => Array.from(document.querySelectorAll(".outlet [data-send-to-screen] button"));
const rail = (id: string) => fireEvent.click(document.querySelector(`[data-rail="${id}"]`)!);

/** Every node path below the root, depth first (menus included: they are screens too). */
function paths(node: MenuNode, above: ResourceNode[] = []): ResourceNode[][] {
  return node.children.flatMap((child) => {
    const here = [...above, child];
    return isMenu(child) ? [here, ...paths(child, here)] : [here];
  });
}

interface Visit {
  name: string;
  view: string;
  send: number;
  state: string | null;
}

async function check(name: string): Promise<Visit> {
  const v = viewName();
  expect(v, name).not.toBeNull();
  if (CONTENT.includes(v!) || CONTENT_S17.includes(v!)) {
    // A content view shows Send once it has loaded (enabled) or failed (shown disabled).
    await waitFor(() => expect(sendButtons().length, name).toBe(1));
  }
  return { name, view: v!, send: sendButtons().length, state: pageState() };
}

describe("US-028-AC1 Send to screen on every content view, and nowhere else", () => {
  test("US-028-AC1: every registered route is visited; content views (slides, text, Quran, PDF, Sunnah) have Send; Home, hubs, lists and Settings have none", async () => {
    const { store } = await renderPagesShell({
      items: [pageNode("slides", SLIDES_URL, "slides"), pageNode("text", TEXT_URL, "text")],
      pages: { ...jsonPage(SLIDES_URL, DOA_JSON), ...jsonPage(TEXT_URL, TEXT_ONLY_JSON) },
    });
    const visits: Visit[] = [await check("Home")];

    for (const path of paths(store().getState().config.resources)) {
      rail("home");
      for (const node of path) {
        // The Resources list, the Mawlid menu and the website's qasidahs are in the tree but reached from their rail entries, not from Home.
        if (RAIL_MENUS[node.id]) {
          fireEvent.click(document.querySelector(`[data-rail-entry="${RAIL_MENUS[node.id]}"]`)!);
          continue;
        }
        // US-064: the sections of Resources are its tabs, not places of their own.
        if (path[0].id === RESOURCES_LIST_ID && isMenu(node)) continue;
        const el = findOnTabs(`.outlet button[data-node-id="${node.id}"]`);
        expect(el, path.map((n) => n.id).join(" > ")).not.toBeNull();
        fireEvent.click(el!);
      }
      visits.push(await check(path.map((n) => n.label).join(" > ")));
    }
    for (const target of ["quran", "sunnah", "settings"]) {
      rail(target);
      visits.push(await check(`rail ${target}`));
    }
    for (const target of [...CONTENT_S17, ...NO_SEND_S17]) {
      fireEvent.click(document.querySelector(`[data-rail-entry="${target}"]`)!);
      visits.push(await check(`rail ${target}`));
    }

    // Every route the app registers, and every built-in screen, was reached (a new route that is
    // neither content nor menu fails here until it is classified).
    const reached = new Set(visits.map((v) => v.view));
    const registered = routes.map((r) => (r.id.startsWith("view:") ? r.id.slice("view:".length) : r.id));
    for (const name of [...registered, ...NO_SEND]) {
      expect([...CONTENT, ...NO_SEND, ...CONTENT_S17, ...NO_SEND_S17], `route ${name} is classified`).toContain(name);
      expect(reached, `screen ${name} was visited`).toContain(name);
    }
    // Both page renderings were reached: slides and text.
    expect(visits.filter((v) => v.view === "page").map((v) => v.state)).toEqual(expect.arrayContaining(["slides", "text"]));

    for (const v of visits) {
      if (CONTENT.includes(v.view) || CONTENT_S17.includes(v.view)) expect(v.send, `${v.name} (${v.view}) has Send`).toBe(1);
      else expect(v.send, `${v.name} (${v.view}) has no Send`).toBe(0);
    }
    // The button carries the label from its owning module.
    rail("sunnah");
    await waitFor(() => expect(sendButtons().map((b) => b.textContent)).toEqual([PRESENTING_STRINGS.send]));
  }, 60_000);
});
