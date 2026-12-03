// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { act, press, click, crumbs, menu, renderShell, viewName, viewParams } from "./helpers/render-shell";
import { seedConfig } from "../../src/config/seed";
import { isMenu, type AppConfig, type ResourceNode } from "../../src/config/schema";

const rows = () => Array.from(document.querySelectorAll('[data-view="list"] [data-node-id]')) as HTMLElement[];
const rowText = (r: HTMLElement) => ({
  n: r.querySelector("[data-row-number]")?.textContent,
  label: r.getAttribute("data-label"),
  tag: r.querySelector("[data-row-tag]")?.textContent,
});

async function openList(programme: "REVAMP" | "RELITE", list: "READ" | "NOR", edit?: (c: AppConfig) => void) {
  const shell = await renderShell({ edit });
  click(programme);
  click(list);
  return shell;
}

const item = (n: number) => press(rows()[n - 1]);

const strip = (n: ResourceNode) => {
  const { id: _id, ...rest } = n as Record<string, unknown>;
  void _id;
  return rest;
};

describe("US-009 READ and NOR itineraries", () => {
  test("US-009-AC1: READ lists the 11 seeded items in order, numbered 1 to 11, each with a Slides, Page or Quran tag", async () => {
    await openList("REVAMP", "READ");
    expect(rows()).toHaveLength(11);
    expect(rows().map(rowText)).toEqual([
      { n: "1", label: "Opening intention and Surah Al-Fatihah", tag: "Page" },
      { n: "2", label: "Azan and doa after Azan", tag: "Slides" },
      { n: "3", label: "Surah Yasin", tag: "Quran" },
      { n: "4", label: "Doa after Surah Yasin", tag: "Slides" },
      { n: "5", label: "Surah Kahfi", tag: "Quran" },
      { n: "6", label: "Doa after Surah Kahfi", tag: "Slides" },
      { n: "7", label: "1 Juz of the Quran", tag: "Quran" },
      { n: "8", label: "Doa after reciting Quran", tag: "Slides" },
      { n: "9", label: "Doa Sayyidul Istighfar 3x", tag: "Slides" },
      { n: "10", label: "Doa for Palestine", tag: "Slides" },
      { n: "11", label: "Qasidah Rahman Ya Rahman", tag: "Page" },
    ]);
    expect(crumbs()).toEqual(["Home", "REVAMP", "READ"]);
  });

  test("US-009-AC1: NOR lists 11 items numbered 1 to 11 as well", async () => {
    await openList("RELITE", "NOR");
    expect(rows().map((r) => rowText(r).n)).toEqual(Array.from({ length: 11 }, (_, i) => String(i + 1)));
    expect(rows().every((r) => ["Slides", "Page", "Quran"].includes(rowText(r).tag ?? ""))).toBe(true);
  });

  test("US-009-AC2: READ item 7 opens the Quran view in juz mode at quran.lastJuz", async () => {
    await openList("REVAMP", "READ", (c) => {
      c.quran.lastJuz = 12;
    });
    item(7);
    expect(viewName()).toBe("quran");
    expect(viewParams()).toEqual({ mode: "juz", juz: 12 });
  });

  test("US-009-AC2: READ item 7 follows lastJuz when it is 1 and when it is 30", async () => {
    for (const juz of [1, 30]) {
      const { unmount } = await openList("REVAMP", "READ", (c) => {
        c.quran.lastJuz = juz;
      });
      item(7);
      expect(viewParams()).toEqual({ mode: "juz", juz });
      unmount();
    }
  });

  test("US-009-AC2: NOR item 7 opens the Quran view in whole-surah mode at surah 67", async () => {
    await openList("RELITE", "NOR", (c) => {
      c.quran.lastJuz = 12;
    });
    item(7);
    expect(viewName()).toBe("quran");
    expect(viewParams()).toEqual({ mode: "surah", surah: 67 });
  });

  test("US-009-AC2: the other 10 items are identical between READ and NOR", async () => {
    const cfg = seedConfig();
    const find = (id: string) => cfg.resources.children.flatMap((p) => (isMenu(p) ? p.children : [])).find((n) => n.id === id)!;
    const read = (find("read") as { children: ResourceNode[] }).children;
    const nor = (find("nor") as { children: ResourceNode[] }).children;
    expect(read).toHaveLength(11);
    expect(nor).toHaveLength(11);
    read.forEach((item, i) => {
      if (i === 6) expect(strip(item)).not.toEqual(strip(nor[i]));
      else expect(strip(item)).toEqual(strip(nor[i]));
    });
    // And on screen: same labels and tags for the 10 shared rows.
    const a = await openList("REVAMP", "READ");
    const readRows = rows().map(rowText);
    a.unmount();
    await openList("RELITE", "NOR");
    const norRows = rows().map(rowText);
    expect(readRows.filter((_, i) => i !== 6)).toEqual(norRows.filter((_, i) => i !== 6));
  });

  test("US-009-AC3: items 3 and 5 open the Quran view in whole-surah mode at surah 36 and surah 18, in READ and in NOR", async () => {
    for (const [programme, list] of [["REVAMP", "READ"], ["RELITE", "NOR"]] as const) {
      const first = await openList(programme, list);
      item(3);
      expect(viewName()).toBe("quran");
      expect(viewParams()).toEqual({ mode: "surah", surah: 36 });
      first.unmount();
      const second = await openList(programme, list);
      item(5);
      expect(viewParams()).toEqual({ mode: "surah", surah: 18 });
      second.unmount();
    }
  });

  test("US-009-AC4: changing an item's label in config changes the list without a rebuild", async () => {
    await openList("REVAMP", "READ", (c) => {
      const read = menu(menu(c.resources.children[0]).children[0]);
      read.children[1].label = "Fixture changed label";
    });
    expect(rows()[1].getAttribute("data-label")).toBe("Fixture changed label");
    expect(rows()).toHaveLength(11);
  });

  test("US-009-AC4: a label changed while the list is open shows at once", async () => {
    const shell = await openList("REVAMP", "READ");
    await act(async () => {
      await shell.store().update((c) => {
        menu(menu(c.resources.children[0]).children[0]).children[1].label = "Live edit label";
      });
    });
    expect(rows()[1].getAttribute("data-label")).toBe("Live edit label");
    expect(crumbs()).toEqual(["Home", "REVAMP", "READ"]);
  });

  test("US-009-AC4: changing a page item's URL in config is what the opened item uses", async () => {
    await openList("REVAMP", "READ", (c) => {
      const item = menu(menu(c.resources.children[0]).children[0]).children[0];
      (item as { url: string }).url = "https://fixture.example/changed-url";
    });
    item(1);
    expect(viewName()).toBe("page");
    expect(document.querySelector('[data-view="page"]')?.getAttribute("data-node-url")).toBe("https://fixture.example/changed-url");
  });
});
