/**
 * US-051 in Chromium and WebKit: the real tablet server (fixture program `remote_fixture`, over
 * dist/) streams to a browser's EventSource. States are published through the fixture's
 * loopback control port, as the app hands them over. Both browser projects share the one
 * fixture server, so every test marks its states and reads only its own.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { APIRequestContext, Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import { TABLET_CONTROL, TABLET_ORIGIN } from "../contract/origins";
import { CSV_COLUMNS, DATA_FILES } from "../../src/quran/files";

type Tablet = Window & { __events: string[] };

/** Open the tablet page and an EventSource on /stream that keeps every event's text. */
async function openStream(page: Page) {
  await page.goto(TABLET_ORIGIN + "/");
  await page.evaluate(() => {
    const w = window as unknown as Tablet;
    w.__events = [];
    new EventSource("/stream").onmessage = (e) => w.__events.push(e.data);
  });
}

async function publish(request: APIRequestContext, state: unknown, stage: { width: number; height: number } | null = null) {
  const r = await request.post(TABLET_CONTROL + "/publish", { data: { state, stage } });
  expect(r.status()).toBe(200);
}

const events = (page: Page) => page.evaluate(() => (window as unknown as Tablet).__events);

/** The parsed events whose view carries `marker`, in arrival order. */
async function marked(page: Page, marker: string) {
  return (await events(page)).map((t) => JSON.parse(t)).filter((e) => e.view && e.view.marker === marker);
}

const unique = (what: string) => `${what}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

test("US-051-AC1: the stream is text/event-stream and its first event, the current view, arrives on connect without a publish", async ({ page, request }) => {
  const head = await request.fetch(TABLET_ORIGIN + "/stream", { method: "HEAD" });
  expect(head.headers()["content-type"]).toBe("text/event-stream");
  await openStream(page);
  await expect.poll(async () => (await events(page)).length, { timeout: 2000 }).toBeGreaterThan(0);
  const first = JSON.parse((await events(page))[0]);
  expect(Object.keys(first).sort()).toEqual(["build", "stage", "view"]);
  expect(first.build).toBe("0.0.0-fixture");
});

test("US-051-AC2: every published state reaches the browser, in the order published", async ({ page, request }) => {
  await openStream(page);
  await expect.poll(async () => (await events(page)).length).toBeGreaterThan(0);
  const marker = unique("ac2");
  for (let n = 0; n < 10; n++) await publish(request, { marker, n });
  await expect.poll(async () => (await marked(page, marker)).length).toBe(10);
  expect((await marked(page, marker)).map((e) => e.view.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

/** A minimal CSV reader for the Quran file (quoted fields may hold commas and doubled quotes). */
function csvFields(line: string): string[] {
  const out = [""];
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && quoted && line[i + 1] === '"') {
      out[out.length - 1] += '"';
      i++;
    } else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) out.push("");
    else out[out.length - 1] += c;
  }
  return out;
}

/** Real verses from data/ (read only), exactly as stored. */
function realVerses(wanted: [number, number][]) {
  const lines = readFileSync(DATA_FILES.text, "utf8").split("\n");
  const header = csvFields(lines[0]);
  const [s, a, ar] = [CSV_COLUMNS.surah, CSV_COLUMNS.ayah, CSV_COLUMNS.arabic].map((n) => header.indexOf(n));
  const sahih = readFileSync(DATA_FILES.translation, "utf8").split("\n");
  return wanted.map(([surah, ayah]) => {
    const row = lines.slice(1).map(csvFields).find((f) => f[s] === String(surah) && f[a] === String(ayah))!;
    const prefix = `${surah}|${ayah}|`;
    return { surah, ayah, arabic: row[ar], translation: sahih.find((l) => l.startsWith(prefix))!.slice(prefix.length) };
  });
}

test("US-051-AC5: verse arabic and translation strings and the sanitised HTML arrive character for character", async ({ page, request }) => {
  await openStream(page);
  await expect.poll(async () => (await events(page)).length).toBeGreaterThan(0);
  const verses = realVerses([[1, 1], [1, 2], [2, 255], [18, 10], [33, 56], [112, 1]]);
  const marker = unique("ac5");
  const quran = { marker, audience: "live", live: { kind: "quran", payload: { verses, textMode: "ar+tr", scale: 100, page: 0, pageCount: 2 }, title: "T" }, keyboard: "on", idleScreen: "revamp" };
  const html = readFileSync("tests/fixtures/remote/sanitised-sayyidul-istighfar.html", "utf8");
  const tricky = readFileSync("tests/fixtures/remote/sanitised-text.html", "utf8");
  const text = { marker, audience: "live", live: { kind: "text", payload: { html, zoom: 160, scroll: 0.5 }, title: "Sayyidul Istighfar" }, keyboard: "on", idleScreen: "revamp" };
  const text2 = { ...text, live: { ...text.live, payload: { html: tricky, zoom: 100, scroll: 0 } } };
  for (const state of [quran, text, text2]) await publish(request, state);
  await expect.poll(async () => (await marked(page, marker)).length).toBe(3);
  // Compared in the page, as the browser holds them: strict string equality, code unit by code unit.
  const same = await page.evaluate(
    ({ marker, verses, html, tricky }) => {
      const got = (window as unknown as Tablet).__events.map((t) => JSON.parse(t)).filter((e) => e.view && e.view.marker === marker);
      const v = got[0].view.live.payload.verses as { arabic: string; translation: string }[];
      return {
        verses: verses.map((x, i) => v[i].arabic === x.arabic && v[i].translation === x.translation),
        html: got[1].view.live.payload.html === html,
        tricky: got[2].view.live.payload.html === tricky,
      };
    },
    { marker, verses, html, tricky },
  );
  expect(same).toEqual({ verses: verses.map(() => true), html: true, tricky: true });
  const got = await marked(page, marker);
  expect(got.map((e) => e.view)).toEqual([quran, text, text2]);
});

test("US-051-AC4: for a fixture PDF of 3 pages no event carries image bytes, and turning a page names the same three asset paths", async ({ page, context, request }) => {
  test.setTimeout(90_000);
  // The host app (production bundle, in-memory bridge) renders the PDF and sends it to screen.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="pdfs"]').click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-pdf-slot="remind"] button').click();
  await (await chooser).setFiles("tests/fixtures/remote/three-pages.pdf");
  await expect(page.locator('[data-pdf-slot="remind"] [data-pdf-slot-file]')).toContainText("three-pages.pdf", { timeout: 20_000 });
  await page.locator('[data-rail="home"]').click();
  await page.getByRole("button", { name: "REVAMP" }).click();
  await page.getByRole("button", { name: "REMIND" }).click();
  await expect(page.locator('[data-pdf-state="ready"]')).toBeVisible({ timeout: 20_000 });
  const send = page.getByRole("button", { name: "Send to screen" });
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await send.click();
  const snapshot = () => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): Record<string, unknown> } }).__REVAMP_MEMORY__.snapshot());
  const first = await snapshot();
  const pages = (first.live as { payload: { pages: string[]; pageCount: number } }).payload;
  expect(pages.pageCount).toBe(3);
  expect(pages.pages.every((p) => p.startsWith("data:image/jpeg;base64,"))).toBe(true);
  expect(new Set(pages.pages).size).toBe(3);

  // The tablet, in its own page, hears the state the host published.
  const tablet = await context.newPage();
  await openStream(tablet);
  await expect.poll(async () => (await events(tablet)).length).toBeGreaterThan(0);
  const marker = unique("ac4");
  await publish(request, { ...first, marker });
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => ((await snapshot()).live as { payload: { page: number } }).payload.page).toBe(2);
  await publish(request, { ...(await snapshot()), marker });
  await expect.poll(async () => (await marked(tablet, marker)).length).toBe(2);
  const raw = (await events(tablet)).filter((t) => t.includes(marker));
  for (const t of raw) expect(t).not.toContain("data:image/");
  const [before, after] = (await marked(tablet, marker)).map((e) => e.view.live.payload);
  expect([before.page, after.page]).toEqual([1, 2]);
  expect(before.pages).toHaveLength(3);
  expect(after.pages).toEqual(before.pages);
  // Each path names that page image's bytes: /asset/<lowercase hex SHA-256 of the bytes>. (That the
  // route answers those bytes is US-051-AC3, proven against the server in Rust: here another
  // browser project may publish in between, and the server keeps the latest state's images only.)
  for (const [i, path] of (before.pages as string[]).entries()) {
    const bytes = Buffer.from(pages.pages[i].split(",")[1], "base64");
    expect(path).toBe(`/asset/${createHash("sha256").update(bytes).digest("hex")}`);
  }
});
