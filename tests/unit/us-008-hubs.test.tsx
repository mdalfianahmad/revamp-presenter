// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { press, click, crumbs, menu, renderShell, screen, viewName, viewParams } from "./helpers/render-shell";

const tiles = () => Array.from(document.querySelectorAll("[data-view] [data-node-id]")).map((e) => e.getAttribute("data-label"));

describe("US-008 programme hubs and CLASS submenu", () => {
  test("US-008-AC1: the REVAMP, RELITE and BTB hubs list their items", async () => {
    const expected: [string, string[]][] = [
      ["REVAMP", ["READ", "REMIND", "CLASS"]],
      ["RELITE", ["NOR", "RECHARGE"]],
      ["BTB", ["PRE-CLASS ZIKIR", "POST-CLASS DUA"]],
    ];
    for (const [programme, items] of expected) {
      const { unmount } = await renderShell();
      click(programme);
      expect(tiles()).toEqual(items);
      unmount();
    }
  });

  test("US-008-AC1: hub labels come from config", async () => {
    await renderShell({
      edit: (c) => {
        menu(menu(c.resources.children[0]).children[0]).label = "Fixture READ";
      },
    });
    click("REVAMP");
    expect(tiles()).toEqual(["Fixture READ", "REMIND", "CLASS"]);
  });

  test("US-008-AC2: CLASS opens a hub with Doa before class and Doa after class", async () => {
    await renderShell();
    click("REVAMP");
    click("CLASS");
    expect(viewName()).toBe("hub");
    expect(tiles()).toEqual(["Doa before class", "Doa after class"]);
    expect(crumbs()).toEqual(["Home", "REVAMP", "CLASS"]);
  });

  test("US-008-AC3: each hub carries its programme (the browser test checks the colours themselves)", async () => {
    for (const [name, programme] of [["REVAMP", "revamp"], ["RELITE", "relite"], ["BTB", "btb"]] as const) {
      const { unmount } = await renderShell();
      click(name);
      expect(document.querySelector('[data-view="hub"]')?.getAttribute("data-programme")).toBe(programme);
      unmount();
    }
  });

  test("US-008-AC3: the CLASS hub keeps the REVAMP programme", async () => {
    await renderShell();
    click("REVAMP");
    click("CLASS");
    expect(document.querySelector('[data-view="hub"]')?.getAttribute("data-programme")).toBe("revamp");
  });

  test("US-008-AC4: opening a page, quran or pdf node opens the matching content view", async () => {
    const { unmount } = await renderShell();
    click("RELITE");
    click("RECHARGE");
    expect(viewName()).toBe("page");
    expect(document.querySelector('[data-view="page"]')?.getAttribute("data-node-id")).toBe("recharge");
    expect(screen.getByRole("heading", { name: "RECHARGE" })).toBeTruthy();
    unmount();

    const second = await renderShell();
    click("REVAMP");
    click("REMIND");
    expect(viewName()).toBe("pdf");
    expect(viewParams()).toEqual({ slot: "remind" });
    second.unmount();

    await renderShell();
    click("BTB");
    click("POST-CLASS DUA");
    expect(viewName()).toBe("pdf");
    expect(viewParams()).toEqual({ slot: "btb-dua" });
  });

  test("US-008-AC4: a quran node opens the quran view", async () => {
    await renderShell();
    click("REVAMP");
    click("READ");
    press(document.querySelector('[data-view="list"] [data-node-id="read-03"]'));
    expect(viewName()).toBe("quran");
    expect(viewParams()).toEqual({ mode: "surah", surah: 36 });
  });

  test("US-008-AC4: a menu node opens a hub or a list by its layout", async () => {
    await renderShell();
    click("REVAMP");
    click("READ");
    expect(viewName()).toBe("list");
    click("Back");
    click("CLASS");
    expect(viewName()).toBe("hub");
  });

  test("US-008-AC4: a menu with no layout opens as a hub", async () => {
    await renderShell({
      edit: (c) => {
        delete menu(c.resources.children[1]).layout;
      },
    });
    click("RELITE");
    expect(viewName()).toBe("hub");
    click("NOR");
    expect(viewName()).toBe("list");
  });

  test("US-008-AC5: a node with an unknown type is shown disabled with the NAV-TYPE message and the hub does not crash", async () => {
    const { mem } = await renderShell({
      edit: (c) => {
        menu(c.resources.children[0]).children.splice(1, 0, { id: "odd", label: "Odd one", type: "hologram" });
      },
    });
    click("REVAMP");
    expect(tiles()).toEqual(["READ", "Odd one", "REMIND", "CLASS"]);
    const odd = document.querySelector('[data-node-id="odd"]') as HTMLButtonElement;
    expect(odd.disabled).toBe(true);
    expect(odd.textContent).toContain("Unsupported item. Code NAV-TYPE.");
    // Clicking it does nothing; the other items still work.
    press(odd);
    expect(viewName()).toBe("hub");
    expect(crumbs()).toEqual(["Home", "REVAMP"]);
    click("CLASS");
    expect(viewName()).toBe("hub");
    // The shown error is logged with its code.
    expect(mem.logLines().some((l) => l.includes(" NAV-TYPE"))).toBe(true);
  });

  test("US-008-AC5: an unknown type inside an itinerary list is disabled too", async () => {
    await renderShell({
      edit: (c) => {
        menu(menu(c.resources.children[0]).children[0]).children[1] = { id: "odd2", label: "Odd row", type: "hologram" };
      },
    });
    click("REVAMP");
    click("READ");
    const odd = document.querySelector('[data-node-id="odd2"]') as HTMLButtonElement;
    expect(odd.disabled).toBe(true);
    expect(odd.textContent).toContain("Unsupported item. Code NAV-TYPE.");
    expect(document.querySelectorAll('[data-view="list"] [data-node-id]')).toHaveLength(11);
  });
});
