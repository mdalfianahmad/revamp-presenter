// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { press, click, crumbs, renderShell, screen, viewName, viewParams } from "./helpers/render-shell";

const railOrder = () => Array.from(document.querySelectorAll("[data-rail]")).map((e) => e.getAttribute("data-rail"));

describe("US-010 Back, breadcrumb and rail", () => {
  test("US-010-AC1: the breadcrumb shows the path of labels from Home to the current view", async () => {
    await renderShell();
    expect(crumbs()).toEqual(["Home"]);
    click("REVAMP");
    expect(crumbs()).toEqual(["Home", "REVAMP"]);
    click("CLASS");
    expect(crumbs()).toEqual(["Home", "REVAMP", "CLASS"]);
    click("Doa after class");
    expect(crumbs()).toEqual(["Home", "REVAMP", "CLASS", "Doa after class"]);
  });

  test("US-010-AC1: the breadcrumb uses the labels in config, including the Home label", async () => {
    await renderShell({
      edit: (c) => {
        c.resources.label = "Fixture home";
        c.resources.children[1].label = "Fixture relite";
      },
    });
    click("Fixture relite");
    expect(crumbs()).toEqual(["Fixture home", "Fixture relite"]);
  });

  test("US-010-AC2: Back goes up one level, one level at a time", async () => {
    await renderShell();
    click("REVAMP");
    click("READ");
    press(document.querySelector('[data-node-id="read-03"]'));
    expect(crumbs()).toEqual(["Home", "REVAMP", "READ", "Surah Yasin"]);
    click("Back");
    expect(crumbs()).toEqual(["Home", "REVAMP", "READ"]);
    expect(viewName()).toBe("list");
    click("Back");
    expect(crumbs()).toEqual(["Home", "REVAMP"]);
    click("Back");
    expect(crumbs()).toEqual(["Home"]);
    expect(viewName()).toBe("home");
  });

  test("US-010-AC2: Back is hidden on Home", async () => {
    await renderShell();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    click("RELITE");
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeNull();
    click("Back");
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  });

  test("US-010-AC3: the rail shows logo, Home, Present, Black, Screenshot, Quran, Sunnah, then Settings, top to bottom", async () => {
    await renderShell();
    expect(railOrder()).toEqual(["logo", "home", "present", "black", "screenshot", "quran", "sunnah", "settings"]);
    const labels = Array.from(document.querySelectorAll("[data-rail] ")).slice(1).map((e) => e.textContent);
    expect(labels).toEqual(["Home", "Present", "Black", "Screenshot", "Quran", "Sunnah", "Settings"]);
    expect(document.querySelector('[data-rail="logo"] img')?.getAttribute("src")).toContain("revamp");
  });

  test("US-010-AC3: as amended (4 December 2026), the rail shows logo, Home, Present, Black, Screenshot, Quran, Sunnah, Resources, Qasidah, then Settings, top to bottom, with the labels from config", async () => {
    await renderShell();
    // The amended entries carry `data-rail-entry`; the PRD rail of the first version keeps `data-rail`.
    const all = Array.from(document.querySelectorAll("[data-rail], [data-rail-entry]"));
    const ids = all.map((e) => e.getAttribute("data-rail") ?? `entry:${e.getAttribute("data-rail-entry")}`);
    expect(ids).toEqual(["logo", "home", "present", "black", "screenshot", "quran", "sunnah", "entry:resources", "entry:qasidah", "settings"]);
    expect(all.slice(1).map((e) => e.textContent)).toEqual(["Home", "Present", "Black", "Screenshot", "Quran", "Sunnah", "Resources", "Qasidah", "Settings"]);
  });

  test("US-010-AC3: the rail Home button goes to Home from anywhere", async () => {
    await renderShell();
    click("REVAMP");
    click("READ");
    press(document.querySelector('[data-rail="home"]'));
    expect(crumbs()).toEqual(["Home"]);
    expect(viewName()).toBe("home");
  });

  test("US-010-AC4: rail Quran opens the Quran view in whole-surah mode at surah 1 when there is no last surah, replacing the path", async () => {
    await renderShell();
    click("REVAMP");
    click("READ");
    press(document.querySelector('[data-rail="quran"]'));
    expect(viewName()).toBe("quran");
    expect(viewParams()).toEqual({ mode: "surah", surah: 1 });
    expect(crumbs()).toEqual(["Home", "Quran"]);
  });

  test("US-010-AC4: rail Quran opens the last used surah", async () => {
    await renderShell({
      edit: (c) => {
        c.quran.lastSurah = 36;
      },
    });
    press(document.querySelector('[data-rail="quran"]'));
    expect(viewParams()).toEqual({ mode: "surah", surah: 36 });
  });

  test("US-010-AC4: an invalid last surah falls back to surah 1", async () => {
    await renderShell({
      edit: (c) => {
        c.quran.lastSurah = 500;
      },
    });
    press(document.querySelector('[data-rail="quran"]'));
    expect(viewParams()).toEqual({ mode: "surah", surah: 1 });
  });

  test("US-010-AC4: rail Sunnah and rail Settings open their views and replace the path with Home then that view", async () => {
    await renderShell();
    click("BTB");
    press(document.querySelector('[data-rail="sunnah"]'));
    expect(viewName()).toBe("sunnah");
    expect(crumbs()).toEqual(["Home", "Sunnah"]);
    click("Back");
    expect(crumbs()).toEqual(["Home"]);
    click("RELITE");
    press(document.querySelector('[data-rail="settings"]'));
    expect(viewName()).toBe("settings");
    expect(crumbs()).toEqual(["Home", "Settings"]);
  });
});
