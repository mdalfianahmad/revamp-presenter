// @vitest-environment jsdom
// Session 16. Alfian DECIDED on 4 December 2026 (replaces ruling K's choice): READ and NOR item 9
// ("Doa Sayyidul Istighfar 3x", revamp.sg/sayyidul-istighfar) is seeded `render: "auto"`, not
// `text`. Its tag follows US-009-AC5: "Page" until the page has been fetched once, then by what
// was found (the real page, captured 4 December 2026, has text and no slide image: "Page").
import { describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { isMenu, type MenuNode, type PageNode } from "../../src/config/schema";
import { seedConfig } from "../../src/config/seed";
import { DOA_JSON, jsonPage, openItem, read, renderPagesShell } from "./helpers/pages-shell";

const SAYYIDUL_JSON = read("tests/fixtures/revamp/sayyidul-istighfar.format-json.json");

function itemNine(id: "read" | "nor"): PageNode {
  const root = seedConfig().resources;
  const programme = root.children.find((n) => n.id === (id === "read" ? "revamp" : "relite")) as MenuNode;
  const menu = programme.children.find((n) => n.id === id);
  if (!menu || !isMenu(menu)) throw new Error(`seed has no ${id} list`);
  return menu.children[8] as PageNode;
}

const tag = (label: string) => document.querySelector(`[data-view="list"] [data-label="${label}"] [data-row-tag]`)?.textContent;
const back = () => act(() => fireEvent.click(screen.getByRole("button", { name: "Back" })));

describe("S16 item 9 seeded auto", () => {
  test("US-009-AC5: READ and NOR item 9 (sayyidul-istighfar) are seeded as page items with render auto", () => {
    for (const id of ["read", "nor"] as const) {
      const item = itemNine(id);
      expect(item.type).toBe("page");
      expect(item.url).toBe("https://www.revamp.sg/sayyidul-istighfar");
      expect(item.render).toBe("auto");
    }
  });

  test("US-009-AC5: seeded item 9 reads Page before its first fetch, opens as text, and reads Page after what was found", async () => {
    const item = itemNine("read");
    await renderPagesShell({ pages: jsonPage(item.url, SAYYIDUL_JSON) });
    act(() => fireEvent.click(screen.getByRole("button", { name: "REVAMP" })));
    act(() => fireEvent.click(screen.getByRole("button", { name: "READ" })));
    expect(tag(item.label)).toBe("Page");
    openItem(item.label);
    await waitFor(() => expect(document.querySelector('[data-page-state="text"]')).not.toBeNull());
    back();
    await waitFor(() => expect(tag(item.label)).toBe("Page"));
  });

  test("US-009-AC5: seeded item 9 follows what was found: when its address serves a page with slide images, its tag turns to Slides", async () => {
    // Only `auto` follows the fetch; a page forced to `text` would keep reading "Page".
    const item = itemNine("read");
    await renderPagesShell({ pages: jsonPage(item.url, DOA_JSON) });
    act(() => fireEvent.click(screen.getByRole("button", { name: "REVAMP" })));
    act(() => fireEvent.click(screen.getByRole("button", { name: "READ" })));
    expect(tag(item.label)).toBe("Page");
    openItem(item.label);
    await waitFor(() => expect(document.querySelector('[data-page-state="slides"]')).not.toBeNull());
    back();
    await waitFor(() => expect(tag(item.label)).toBe("Slides"));
  });
});

