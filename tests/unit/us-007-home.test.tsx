// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { click, crumbs, renderShell, screen, viewName } from "./helpers/render-shell";
import { PROGRAMME_LOGOS } from "../../src/nav/logos";

describe("US-007 Home with three logo buttons", () => {
  test("US-007-AC1: Home shows exactly three buttons in the order Revamp, Relite, BTB, each with its logo file and its name from config", async () => {
    await renderShell();
    const home = document.querySelector('[data-view="home"]') as HTMLElement;
    const buttons = Array.from(home.querySelectorAll("button"));
    expect(buttons).toHaveLength(3);
    expect(buttons.map((b) => b.getAttribute("data-programme"))).toEqual(["revamp", "relite", "btb"]);
    expect(buttons.map((b) => b.textContent)).toEqual(["REVAMP", "RELITE", "BTB"]);
    const srcs = buttons.map((b) => b.querySelector("img")?.getAttribute("src"));
    expect(srcs).toEqual([PROGRAMME_LOGOS.revamp, PROGRAMME_LOGOS.relite, PROGRAMME_LOGOS.btb]);
    expect(srcs[0]).toContain("revamp");
    expect(srcs[1]).toContain("relite");
    expect(srcs[2]).toContain("btb");
  });

  test("US-007-AC1: the programme name under each logo is read from config, not built in", async () => {
    await renderShell({
      edit: (c) => {
        c.resources.children[0].label = "Fixture name one";
        c.resources.children[2].label = "Fixture name three";
      },
    });
    const names = Array.from(document.querySelectorAll('[data-view="home"] button')).map((b) => b.textContent);
    expect(names).toEqual(["Fixture name one", "RELITE", "Fixture name three"]);
  });

  test("US-007-AC1: a programme that is missing from config is not shown and nothing crashes", async () => {
    await renderShell({
      edit: (c) => {
        c.resources.children.splice(1, 1);
      },
    });
    const home = document.querySelector('[data-view="home"]') as HTMLElement;
    expect(Array.from(home.querySelectorAll("button")).map((b) => b.getAttribute("data-programme"))).toEqual(["revamp", "btb"]);
  });

  test("US-007-AC2: each logo is a real button element, in the tab order, with the programme name as its accessible name", async () => {
    await renderShell();
    for (const name of ["REVAMP", "RELITE", "BTB"]) {
      const b = screen.getByRole("button", { name });
      expect(b.tagName).toBe("BUTTON");
      expect((b as HTMLButtonElement).disabled).toBe(false);
      expect(b.tabIndex).toBe(0);
      expect(b.getAttribute("type")).toBe("button");
      // The logo image is decoration; the name is the programme name only.
      expect(b.querySelector("img")?.getAttribute("alt")).toBe("");
    }
  });

  test("US-007-AC4: clicking a button opens that programme's hub", async () => {
    for (const [name, programme] of [["REVAMP", "revamp"], ["RELITE", "relite"], ["BTB", "btb"]] as const) {
      const { unmount } = await renderShell();
      click(name);
      expect(viewName()).toBe("hub");
      expect(document.querySelector('[data-view="hub"]')?.getAttribute("data-programme")).toBe(programme);
      expect(crumbs()).toEqual(["Home", name]);
      unmount();
    }
  });
});
