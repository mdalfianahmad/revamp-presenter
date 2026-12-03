// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { act, fireEvent, press, renderShell, screen, viewName } from "./helpers/render-shell";
import { flattenTree } from "../../src/nav/model";
import { seedConfig, seedResources } from "../../src/config/seed";
import type { AppConfig } from "../../src/config/schema";

const URL_MESSAGE = "Enter a full link starting with https://";

async function openEditor(options: Parameters<typeof renderShell>[0] = {}) {
  const shell = await renderShell(options);
  press(document.querySelector('[data-rail="settings"]'));
  expect(viewName()).toBe("settings");
  expect(document.querySelector("[data-resource-list]"), "the resource list on the Settings screen").not.toBeNull();
  return shell;
}

function row(id: string): HTMLElement {
  const el = document.querySelector(`[data-resource-list] [data-node-id="${id}"]`);
  expect(el, `row for node ${id} in the resource list`).not.toBeNull();
  return el as HTMLElement;
}
function input(id: string, field: string): HTMLInputElement {
  const el = row(id).querySelector(`input[data-field="${field}"]`);
  expect(el, `${field} field of node ${id}`).not.toBeNull();
  return el as HTMLInputElement;
}
const savedConfig = (shell: Awaited<ReturnType<typeof openEditor>>) => JSON.parse(shell.mem.files()["config.json"]) as AppConfig;
const saves = (shell: Awaited<ReturnType<typeof openEditor>>) => shell.mem.mutations.filter((m) => m === "configSave").length;
const find = (c: AppConfig, id: string) => flattenTree(c.resources).find((x) => x.node.id === id)!.node as Record<string, unknown>;

function type(el: HTMLInputElement, value: string) {
  fireEvent.change(el, { target: { value } });
}
const enter = (el: HTMLInputElement) => fireEvent.keyDown(el, { key: "Enter" });
/** Let queued saves run, so "nothing was saved" is checked after a save could have happened. */
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });

describe("US-041 resource list editor", () => {
  test("US-041-AC1: the list shows every node of the tree indented by level, with label, URL for pages and surah number for surah-mode quran nodes", async () => {
    await openEditor();
    const all = flattenTree(seedResources());
    const rows = Array.from(document.querySelectorAll("[data-resource-list] [data-node-id]")) as HTMLElement[];
    expect(rows).toHaveLength(all.length);
    expect(rows.map((r) => r.getAttribute("data-node-id"))).toEqual(all.map((x) => x.node.id));
    for (const { node, depth } of all) {
      const r = row(node.id);
      expect(r.getAttribute("data-depth")).toBe(String(depth));
      expect(parseInt(r.style.paddingLeft)).toBe(depth * parseInt(row("revamp").style.paddingLeft));
      expect(input(node.id, "label").value).toBe(node.label);
      const url = r.querySelector('input[data-field="url"]') as HTMLInputElement | null;
      const surah = r.querySelector('input[data-field="surah"]') as HTMLInputElement | null;
      if (node.type === "page") expect(url?.value).toBe((node as { url: string }).url);
      else expect(url).toBeNull();
      if (node.type === "quran" && (node as { mode: string }).mode === "surah") expect(surah?.value).toBe(String((node as { surah: number }).surah));
      else expect(surah).toBeNull();
    }
    // Deeper nodes are indented more than shallower ones.
    expect(parseInt(row("read-01").style.paddingLeft)).toBeGreaterThan(parseInt(row("read").style.paddingLeft));
    expect(parseInt(row("read").style.paddingLeft)).toBeGreaterThan(parseInt(row("revamp").style.paddingLeft));
    // It is all in one list element.
    expect(document.querySelectorAll("[data-resource-list]")).toHaveLength(1);
  });

  test("US-041-AC1: a juz-mode quran node has a label but no surah field", async () => {
    await openEditor();
    expect(input("read-07", "label").value).toBe("1 Juz of the Quran");
    expect(row("read-07").querySelector('input[data-field="surah"]')).toBeNull();
    expect(input("nor-07", "surah").value).toBe("67");
  });

  test("US-041-AC2: editing a label saves on Enter, and not before", async () => {
    const shell = await openEditor();
    const before = saves(shell);
    const el = input("recharge", "label");
    for (const partial of ["R", "Re", "Rec", "New name"]) type(el, partial);
    await settle();
    expect(saves(shell)).toBe(before);
    expect(find(savedConfig(shell), "recharge").label).toBe("RECHARGE");
    enter(el);
    await act(async () => undefined);
    expect(saves(shell)).toBe(before + 1);
    expect(find(savedConfig(shell), "recharge").label).toBe("New name");
  });

  test("US-041-AC2: editing a URL saves on leaving the field", async () => {
    const shell = await openEditor();
    const before = saves(shell);
    const el = input("recharge", "url");
    type(el, "https://fixture.example/moved");
    await settle();
    expect(saves(shell)).toBe(before);
    fireEvent.blur(el);
    await act(async () => undefined);
    expect(saves(shell)).toBe(before + 1);
    expect(find(savedConfig(shell), "recharge").url).toBe("https://fixture.example/moved");
  });

  test("US-041-AC2: leaving a field that was not changed saves nothing", async () => {
    const shell = await openEditor();
    const before = saves(shell);
    fireEvent.blur(input("recharge", "label"));
    enter(input("recharge", "url"));
    await act(async () => undefined);
    expect(saves(shell)).toBe(before);
  });

  test("US-041-AC2: the navigation screens show the new label without a restart", async () => {
    const shell = await openEditor();
    const el = input("relite", "label");
    type(el, "Fixture relite");
    enter(el);
    await act(async () => undefined);
    press(document.querySelector('[data-rail="home"]'));
    expect(screen.getByRole("button", { name: "Fixture relite" })).toBeTruthy();
    press(screen.getByRole("button", { name: "Fixture relite" }));
    expect(Array.from(document.querySelectorAll("[data-crumb]")).map((e) => e.textContent)).toEqual(["Home", "Fixture relite"]);
    expect(saves(shell)).toBeGreaterThan(1);
  });

  test("US-041-AC3: an empty URL shows the message inline and is not saved", async () => {
    const shell = await openEditor();
    const before = saves(shell);
    const file = shell.mem.files()["config.json"];
    const el = input("recharge", "url");
    type(el, "");
    enter(el);
    await settle();
    expect(row("recharge").textContent).toContain(URL_MESSAGE);
    expect(el.getAttribute("aria-invalid")).toBe("true");
    expect(saves(shell)).toBe(before);
    expect(shell.mem.files()["config.json"]).toBe(file);
  });

  test("US-041-AC3: a link that is not http or https, or has no host, is rejected and not saved", async () => {
    const shell = await openEditor();
    const file = shell.mem.files()["config.json"];
    for (const bad of ["ftp://fixture.example/a", "www.fixture.example/a", "fixture.example", "javascript:alert(1)", "https://", "https:/", "mailto:a@b.c", "  "]) {
      const el = input("recharge", "url");
      type(el, bad);
      fireEvent.blur(el);
      await settle();
      expect(row("recharge").textContent, bad).toContain(URL_MESSAGE);
      expect(shell.mem.files()["config.json"], bad).toBe(file);
    }
    expect(saves(shell)).toBe(1); // only the seed written at start
  });

  test("US-041-AC3: a partial URL being typed is never saved, and a valid http or https link is", async () => {
    const shell = await openEditor();
    const el = input("recharge", "url");
    for (const partial of ["h", "ht", "htt", "http", "https", "https:", "https:/", "https://", "https://f"]) type(el, partial);
    await settle();
    expect(saves(shell)).toBe(1);
    type(el, "http://fixture.example/plain");
    fireEvent.blur(el);
    await act(async () => undefined);
    expect(find(savedConfig(shell), "recharge").url).toBe("http://fixture.example/plain");
    expect(row("recharge").textContent).not.toContain(URL_MESSAGE);
  });

  test("US-041-AC4: a surah number outside 1 to 114 is rejected inline and not saved", async () => {
    const shell = await openEditor();
    const file = shell.mem.files()["config.json"];
    for (const bad of ["0", "115", "-1", "abc", "", "18.5", "1e2", " 7"]) {
      const el = input("nor-07", "surah");
      type(el, bad);
      enter(el);
      await settle();
      expect(row("nor-07").textContent, JSON.stringify(bad)).toContain("1 to 114");
      expect(shell.mem.files()["config.json"], bad).toBe(file);
    }
    expect(find(savedConfig(shell), "nor-07").surah).toBe(67);
  });

  test("US-041-AC4: the edges 1 and 114 are accepted and saved as numbers", async () => {
    const shell = await openEditor();
    for (const ok of ["1", "114"]) {
      const el = input("nor-07", "surah");
      type(el, ok);
      enter(el);
      await act(async () => undefined);
      expect(find(savedConfig(shell), "nor-07").surah).toBe(Number(ok));
    }
  });

  test("US-041-AC5: an empty label is rejected inline and not saved", async () => {
    const shell = await openEditor();
    const file = shell.mem.files()["config.json"];
    for (const bad of ["", "   "]) {
      const el = input("remind", "label");
      type(el, bad);
      enter(el);
      await settle();
      expect(row("remind").textContent).toContain("Enter a name.");
      expect(shell.mem.files()["config.json"]).toBe(file);
    }
    expect(find(savedConfig(shell), "remind").label).toBe("REMIND");
  });

  test("US-041-AC6: Restore default list asks first; cancelling changes nothing", async () => {
    const shell = await openEditor();
    const el = input("recharge", "label");
    type(el, "Edited");
    enter(el);
    await act(async () => undefined);
    const file = shell.mem.files()["config.json"];
    press(screen.getByRole("button", { name: "Restore default list" }));
    await settle();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(shell.mem.files()["config.json"]).toBe(file);
    press(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(shell.mem.files()["config.json"]).toBe(file);
    expect(input("recharge", "label").value).toBe("Edited");
  });

  test("US-041-AC6: confirming replaces resources with the seed tree and leaves every other setting unchanged", async () => {
    const shell = await openEditor({
      edit: (c) => {
        c.idle.screen = "btb";
        c.text.defaultZoom = 220;
        c.quran.lastJuz = 9;
        c.display.target = "Fixture Monitor";
        c.resources.children = c.resources.children.slice(0, 1);
        (c as Record<string, unknown>).legacyNote = "keep";
      },
    });
    const before = savedConfig(shell);
    expect(flattenTree(before.resources).length).toBeLessThan(flattenTree(seedResources()).length);
    press(screen.getByRole("button", { name: "Restore default list" }));
    press(screen.getByRole("button", { name: "Restore" }));
    await act(async () => undefined);
    const after = savedConfig(shell);
    expect(after.resources).toEqual(seedResources());
    const { resources: _a, ...restAfter } = after;
    const { resources: _b, ...restBefore } = before;
    void _a;
    void _b;
    expect(restAfter).toEqual(restBefore);
    expect(after.idle.screen).toBe("btb");
    expect(document.querySelectorAll("[data-resource-list] [data-node-id]")).toHaveLength(flattenTree(seedResources()).length);
  });

  test("US-041-AC7: editing the node whose content is live does not change the live content", async () => {
    const shell = await openEditor();
    const live = { audience: "live", live: { kind: "text", payload: { html: "<p>fixture</p>", zoom: 160 }, title: "RECHARGE" }, keyboard: "on" };
    await shell.mem.host.publishPresenting(live);
    const publishes = shell.mem.mutations.filter((m) => m === "publishPresenting").length;
    const label = input("recharge", "label");
    type(label, "Renamed while live");
    enter(label);
    const url = input("recharge", "url");
    type(url, "https://fixture.example/changed-while-live");
    fireEvent.blur(url);
    await act(async () => undefined);
    // The edit was saved ...
    expect(find(savedConfig(shell), "recharge").label).toBe("Renamed while live");
    // ... and what the audience sees is exactly what was sent.
    expect(await shell.mem.audience.requestPresenting()).toEqual(live);
    expect(shell.mem.snapshot()).toEqual(live);
    expect(shell.mem.mutations.filter((m) => m === "publishPresenting")).toHaveLength(publishes);
  });

  test("US-041-AC1: with a newer-version config the list is shown read-only: notice shown, every field and Restore disabled, nothing saved", async () => {
    const files = { "config.json": JSON.stringify({ ...seedConfig(), configVersion: 9999 }) };
    const shell = await openEditor({ files });
    const card = document.querySelector('[data-card="resources"]') as HTMLElement;
    expect(card.textContent).toContain("These settings are read-only because they were made by a newer version.");
    const inputs = Array.from(card.querySelectorAll("input")) as HTMLInputElement[];
    expect(inputs.length).toBe(document.querySelectorAll("[data-resource-list] [data-node-id]").length + flattenTree(seedResources()).filter((x) => x.node.type === "page" || (x.node.type === "quran" && (x.node as { mode: string }).mode === "surah")).length);
    for (const el of inputs) expect(el.readOnly, el.getAttribute("aria-label") ?? "").toBe(true);
    expect((screen.getByRole("button", { name: "Restore default list" }) as HTMLButtonElement).disabled).toBe(true);
    const el = input("recharge", "label");
    type(el, "Blocked");
    enter(el);
    await settle();
    expect(shell.mem.files()["config.json"]).toBe(files["config.json"]);
    expect(saves(shell)).toBe(0);
  });

  test("US-041-AC1: a config this version can write is not read-only", async () => {
    await openEditor();
    const card = document.querySelector('[data-card="resources"]') as HTMLElement;
    expect(card.textContent).not.toContain("read-only");
    expect(input("recharge", "label").readOnly).toBe(false);
    expect((screen.getByRole("button", { name: "Restore default list" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
