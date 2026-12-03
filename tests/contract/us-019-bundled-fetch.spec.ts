// Contract (US-004-AC6 rule) for the bundled-file read behind bridge `readBundled`
// (`src/platform/bundled.ts`): in both engines a same-origin `fetch` of a file in the built
// bundle gives its exact bytes through `Response.arrayBuffer`, a strict UTF-8 `TextDecoder`
// keeps every byte. A missing file is NOT reliably a not-ok answer: a static server with an
// app fallback (vite preview here) answers 200 with the app page. The bridge therefore cannot
// rely on the status alone; the loader's count and shape checks reject such a body (US-019-AC5).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "../harness/fixtures";
import { DATA_FILES } from "../../src/quran/files";

const ROOT = resolve(import.meta.dirname, "../..");

test("US-019-AC3: a same-origin fetch of a bundled file gives its exact bytes; a missing file does not give a data file (contract)", async ({ page, blocked, consoleErrors }) => {
  await page.goto("/audience.html");
  const r = await page.evaluate(async (path) => {
    const res = await fetch(new URL(path, document.baseURI).href);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const back = new TextEncoder().encode(text);
    const missing = await fetch(new URL("data/no-such-file.txt", document.baseURI).href);
    const missingBody = missing.ok ? await missing.text() : "";
    return { ok: res.ok, bytes: Array.from(bytes), same: back.length === bytes.length && back.every((b, i) => b === bytes[i]), missingIsData: missing.ok && !missingBody.trimStart().startsWith("<") };
  }, DATA_FILES.metadata);
  expect(r.ok).toBe(true);
  expect(new Uint8Array(r.bytes)).toEqual(new Uint8Array(readFileSync(resolve(ROOT, DATA_FILES.metadata))));
  expect(r.same).toBe(true);
  expect(r.missingIsData).toBe(false);
  expect(blocked).toEqual([]);
  expect(consoleErrors.filter((e) => !e.includes("404"))).toEqual([]);
});
