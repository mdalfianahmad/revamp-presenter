// US-027-AC3 and AC4 on the production bundle: the notice and the translation are served from
// the built app byte for byte as in the repo (the translation's comment footer included), and
// the Tauri bundle lists them as resources.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "../harness/fixtures";
import { DATA_FILES } from "../../src/quran/files";

const ROOT = resolve(import.meta.dirname, "../..");
const repo = (p: string) => new Uint8Array(readFileSync(resolve(ROOT, p)));

async function served(page: import("@playwright/test").Page, path: string): Promise<Uint8Array> {
  await page.goto("/audience.html");
  const bytes = await page.evaluate(async (p) => Array.from(new Uint8Array(await (await fetch(p)).arrayBuffer())), path);
  return new Uint8Array(bytes);
}

test("US-027-AC3: TANZIL_NOTICE.txt is in the built app, byte-identical to the repo file, and a Tauri resource", async ({ page }) => {
  expect(DATA_FILES.notice.endsWith("TANZIL_NOTICE.txt")).toBe(true);
  expect(await served(page, DATA_FILES.notice)).toEqual(repo(DATA_FILES.notice));
  expect(new Uint8Array(readFileSync(resolve(ROOT, "dist", DATA_FILES.notice)))).toEqual(repo(DATA_FILES.notice));
  const conf = JSON.parse(readFileSync(resolve(ROOT, "src-tauri/tauri.conf.json"), "utf8"));
  expect(conf.bundle.resources[`../${DATA_FILES.notice}`]).toBe(DATA_FILES.notice);
});

test("US-027-AC4: the comment footer of en.sahih.txt is preserved in the bundled file", async ({ page }) => {
  const original = repo(DATA_FILES.translation);
  const bundled = await served(page, DATA_FILES.translation);
  expect(bundled).toEqual(original);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bundled);
  const footer = text.split("\n").filter((l) => l.startsWith("#"));
  expect(footer.length).toBeGreaterThan(3);
  expect(text.endsWith(new TextDecoder().decode(original).slice(-200))).toBe(true);
  const conf = JSON.parse(readFileSync(resolve(ROOT, "src-tauri/tauri.conf.json"), "utf8"));
  expect(conf.bundle.resources[`../${DATA_FILES.translation}`]).toBe(DATA_FILES.translation);
});
