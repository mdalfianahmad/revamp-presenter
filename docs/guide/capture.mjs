/**
 * Takes the screenshots of the user guide from the real production bundle (in-memory bridge).
 * Run after `npm run build`:  node docs/guide/capture.mjs
 * Needs the internet: the resource pages and slides come from revamp.sg, through curl.
 * A changed button or screen: run this again, then render.mjs. The layout is guide.html.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../..");
const OUT = join(HERE, "shots");
const PORT = 4199;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SITE = "https://www.revamp.sg";
const SLIDES = { slug: "doa-after-azan", label: "Azan and doa after Azan" };
const TEXT = { slug: "sayyidul-istighfar", label: "Doa Sayyidul Istighfar 3x" };
const PACKED_HADRAH = "assets/hadrah/Hadrah_Basaudan.pdf";
const SUNNAH = "https://sunnah.com";

const curl = (url) => execFileSync("curl", ["-sfL", "--max-time", "40", url], { maxBuffer: 1 << 28 });
const pages = { [SUNNAH]: { status: 200, contentType: "text/html", body: "<p>ok</p>" } };
for (const { slug } of [SLIDES, TEXT]) {
  const url = `${SITE}/${slug}?format=json`;
  pages[url] = { status: 200, contentType: "application/json", body: curl(url).toString("utf8") };
}

mkdirSync(OUT, { recursive: true });
// CHROMIUM_PATH: a Chromium to use when Playwright has none of its own.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const server = spawn(process.execPath, [join(ROOT, "node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
const images = new Map();

async function open(size = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2 });
  context.setDefaultTimeout(20_000);
  const page = await context.newPage();
  await page.addInitScript((t) => { window.__REVAMP_MEMORY_PAGES__ = t; }, pages);
  await page.route("https://images.squarespace-cdn.com/**", (route) => {
    const url = route.request().url();
    if (!images.has(url)) images.set(url, curl(url));
    return route.fulfill({ status: 200, contentType: "image/png", body: images.get(url) });
  });
  await page.goto(ORIGIN);
  await page.locator('[data-view="home"]').waitFor();
  return page;
}

/** Ring controls, with a number when given. Drawn over the app, removed again after the shot. */
async function shoot(page, name, { rings = [], clip, pad = 0 } = {}) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  const boxes = [];
  for (const { sel, n, side = "right" } of rings) {
    const b = await page.locator(sel).first().boundingBox();
    if (!b) throw new Error(`${name}: ${sel} is not on screen`);
    boxes.push({ ...b, n, side });
  }
  await page.evaluate((list) => {
    for (const { x, y, width, height, n, side } of list) {
      const ring = document.createElement("div");
      ring.className = "guide-mark";
      ring.style.cssText = `position:fixed;z-index:99999;pointer-events:none;box-sizing:border-box;left:${x - 5}px;top:${y - 5}px;width:${width + 10}px;height:${height + 10}px;border:4px solid #ffc53d;border-radius:12px;box-shadow:0 0 0 2px rgba(0,0,0,.55)`;
      document.body.append(ring);
      if (n === undefined) continue;
      const at = { right: [x + width - 8, y - 20], left: [x - 24, y - 20], after: [x + width + 12, y + height / 2 - 16], before: [x - 44, y + height / 2 - 16], inside: [x + 8, y + 8] }[side];
      const badge = document.createElement("div");
      badge.className = "guide-mark";
      badge.textContent = n;
      badge.style.cssText = `position:fixed;z-index:100000;pointer-events:none;left:${at[0]}px;top:${at[1]}px;width:32px;height:32px;border-radius:50%;background:#ffc53d;color:#16110f;font:700 19px/32px "DM Sans",sans-serif;text-align:center;box-shadow:0 0 0 2px rgba(0,0,0,.55)`;
      document.body.append(badge);
    }
  }, boxes);
  let area = clip;
  if (typeof clip === "string") {
    const b = await page.locator(clip).first().boundingBox();
    area = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + 2 * pad, height: b.height + 2 * pad };
  }
  await page.screenshot({ path: join(OUT, `${name}.png`), clip: area });
  await page.evaluate(() => document.querySelectorAll(".guide-mark").forEach((e) => e.remove()));
  console.log(name);
}

const send = (page) => page.locator("[data-send-to-screen] button").click();
async function openRead(page, label) {
  await page.locator('[data-rail="home"]').click();
  await page.locator('[data-programme="revamp"]').first().click();
  await page.locator('.hub-tile[data-label="READ"]').click();
  await page.locator(`[data-view="list"] [data-label="${label}"]`).click();
}
/** Press a button that opens the file dialog, and choose a file in it. */
async function choose(page, button, file) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator(button).click();
  await (await chooser).setFiles(file);
}
const SEND = "[data-send-to-screen] button";

const shots = {
  async programmes() {
    const page = await open({ width: 1100, height: 640 });
    await shoot(page, "home", { clip: ".outlet", rings: [{ sel: '.logo-tile[data-programme="revamp"]', n: 1 }] });
    await page.locator('.logo-tile[data-programme="revamp"]').click();
    await shoot(page, "hub", { clip: ".outlet", rings: [{ sel: '.hub-tile[data-label="READ"]', n: 2 }] });
    await page.locator('.hub-tile[data-label="READ"]').click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.mouse.move(700, 780);
    await shoot(page, "list", { clip: { x: 92, y: 88, width: 1188, height: 212 }, rings: [{ sel: `[data-label="${SLIDES.label}"]`, n: 3 }] });
  },
  async slides() {
    const page = await open();
    await openRead(page, SLIDES.label);
    await page.locator("[data-slide-counter]").waitFor();
    await page.waitForTimeout(2500);
    await shoot(page, "send", { clip: { x: 370, y: 400, width: 640, height: 400 }, rings: [{ sel: SEND }] });
    await page.getByRole("button", { name: "Next slide" }).click();
    await send(page);
    await page.locator("[data-live-panel]").waitFor();
    await shoot(page, "audience", { clip: "[data-live-panel] [data-preview]" });
    await shoot(page, "bar", { clip: "[data-control-bar]", rings: [{ sel: "[data-control-bar] [data-black-control]" }, { sel: ".control-bar__button--stop" }] });
    await shoot(page, "bar-page", { clip: "[data-control-bar]", rings: [{ sel: '[data-control-bar] [aria-label="Previous"]' }, { sel: '[data-control-bar] [aria-label="Next"]' }, { sel: "[data-keyboard-toggle]" }] });
    // After Send the live preview is large and the slides are numbered thumbnails beside it (US-032-AC5, AC8).
    await page.locator('[data-thumb-index="4"]').click();
    await page.waitForTimeout(2500);
    await shoot(page, "two-places", { clip: { x: 92, y: 0, width: 1188, height: 730 }, rings: [{ sel: "[data-live-panel] [data-preview]", n: "A", side: "inside" }, { sel: '[data-control-bar] [aria-label="Previous"]', n: "A", side: "before" }, { sel: '[data-control-bar] [aria-label="Next"]' }, { sel: "[data-thumb-strip]", n: "B", side: "left" }, { sel: SEND, n: "C", side: "left" }] });
  },
  async text() {
    const page = await open();
    await openRead(page, TEXT.label);
    await page.locator("[data-text-view]").waitFor();
    await send(page);
    await page.locator("[data-live-panel]").waitFor();
    const box = await page.locator("[data-live-panel] [data-preview]").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(800);
    await shoot(page, "scroll", { clip: { x: 92, y: 0, width: 1188, height: 650 }, rings: [{ sel: "[data-live-panel] [data-preview]" }] });
  },
  async qasidah() {
    const page = await open();
    await page.locator('[data-rail-entry="qasidah"]').click();
    await page.locator("[data-qasidah-grid]").waitFor();
    for (const id of ["quran", "sunnah", "settings"]) await shoot(page, `rail-${id}`, { clip: `[data-rail="${id}"]` });
    for (const id of ["qasidah", "mawlid", "pdfs", "resources"]) await shoot(page, `rail-${id}`, { clip: `[data-rail-entry="${id}"]` });
    await page.locator("[data-qasidah-search]").fill("ahmad");
    await shoot(page, "qasidah", { clip: { x: 92, y: 76, width: 1188, height: 230 }, rings: [{ sel: "[data-qasidah-search]", n: 2, side: "left" }, { sel: "[data-qasidah-id]", n: 3 }] });
    await page.locator("[data-qasidah-search]").fill("");
    await page.locator("[data-qasidah-add-open]").click();
    await page.locator("[data-qasidah-add-file]").setInputFiles({ name: "my-qasidah.pdf", mimeType: "application/pdf", buffer: readFileSync(join(ROOT, "tests/fixtures/pdf/four-three.pdf")) });
    await page.locator("[data-qasidah-add-name]").fill("My Qasidah");
    await shoot(page, "qasidah-add", { clip: "[data-qasidah-add-form]", pad: 10, rings: [{ sel: "[data-qasidah-add-file]", n: 2, side: "left" }, { sel: "[data-qasidah-add-name]", n: 3, side: "left" }, { sel: "[data-qasidah-add-submit]", n: 4 }] });
    await page.locator("[data-qasidah-add-submit]").click();
    const tile = page.locator("[data-qasidah-added]");
    await tile.waitFor({ timeout: 10000 });
  },
  async mawlid() {
    const page = await open();
    // The browser build has no packed PDF, so the same file is chosen in Settings first.
    await page.locator('[data-rail="settings"]').click();
    await choose(page, '[data-pdf-slot="hadrah-basaudan"] button', join(ROOT, PACKED_HADRAH));
    await page.locator('[data-pdf-slot="hadrah-basaudan"] [data-pdf-slot-file]', { hasText: ".pdf" }).waitFor();
    await page.locator('[data-rail-entry="mawlid"]').click();
    await shoot(page, "mawlid", { clip: ".outlet", rings: [{ sel: '.hub-tile[data-label="Hadrah Basaudan"]', n: 2 }] });
    await page.locator('.hub-tile[data-label="Hadrah Basaudan"]').click();
    await page.locator('[data-pdf-state="ready"]').waitFor();
    await page.locator("[data-slide-section]").nth(2).click();
    await page.waitForTimeout(2500);
    await shoot(page, "mawlid-parts", { clip: { x: 80, y: 60, width: 1200, height: 740 }, rings: [{ sel: '[data-slide-section][aria-current="true"]', n: 3 }] });
  },
  async pdfs() {
    const page = await open();
    await page.locator('[data-rail-entry="pdfs"]').click();
    await choose(page, "[data-pdfs-choose]", { name: "Friday talk.pdf", mimeType: "application/pdf", buffer: readFileSync(join(ROOT, "tests/fixtures/pdf/four-three.pdf")) });
    await page.locator('[data-pdf-state="ready"]').waitFor();
    await page.locator('[data-rail-entry="pdfs"]').click();
    await page.locator("[data-pdfs-open]").waitFor();
    await shoot(page, "pdfs", { clip: { x: 92, y: 76, width: 1188, height: 350 }, rings: [{ sel: "[data-pdfs-choose]", n: 2 }, { sel: "[data-pdfs-open]" }] });
  },
  async quran() {
    const page = await open({ width: 1024, height: 700 });
    await page.locator('[data-rail="quran"]').click();
    await page.locator("[data-verse-list]").waitFor();
    await page.getByRole("button", { name: "Pick verses" }).click();
    await page.locator("[data-quran-input]").fill("18:10-12");
    await page.locator("[data-quran-input]").press("Enter");
    await page.locator('[data-verse="18:10"]').scrollIntoViewIfNeeded();
    await page.locator('[data-verse="18:10"]').evaluate((e) => e.scrollIntoView({ block: "start" }));
    await shoot(page, "quran", { clip: { x: 80, y: 46, width: 944, height: 654 }, rings: [{ sel: '[aria-label="Show"]', n: 2 }, { sel: "[data-quran-input]", n: 3 }, { sel: '[aria-label="Text"]', n: 4 }, { sel: SEND, n: 5, side: "left" }] });
  },
  async sunnah() {
    const page = await open({ width: 1024, height: 700 });
    await page.locator('[data-rail="sunnah"]').click();
    await page.locator("[data-sunnah-area]").waitFor();
    await page.waitForTimeout(500);
    // sunnah.com is a separate native surface that exists only in the installed app. It is drawn
    // here as a plain sketch, and the guide says so. No hadith text is made up.
    await page.locator("[data-sunnah-area]").evaluate((el) => {
      const bar = (w, right = false) => `<div style="height:13px;border-radius:7px;background:#cfd4d3;width:${w}%;margin:0 0 13px ${right ? "auto" : "0"}"></div>`;
      const card = `<div style="background:#fff;border:1px solid #dfe3e2;border-radius:8px;padding:26px 28px;margin-bottom:22px;display:grid;grid-template-columns:1fr 1fr;gap:44px"><div>${bar(45)}${bar(100)}${bar(96)}${bar(62)}</div><div>${bar(100, true)}${bar(92, true)}${bar(70, true)}</div></div>`;
      const sketch = document.createElement("div");
      sketch.style.cssText = "position:absolute;inset:0;background:#f3f5f4;color:#2b5b57;font-family:'DM Sans',sans-serif;overflow:hidden";
      sketch.innerHTML = `<div style="background:#3f7f79;color:#fff;padding:18px 40px;display:flex;align-items:center;gap:30px"><b style="font-size:23px">sunnah.com</b><span data-sketch-search style="flex:1;background:#fff;color:#5e6b69;border-radius:6px;padding:11px 16px;font-size:18px">Search hadith…</span></div><div style="padding:30px 40px"><div data-sketch-card>${card}</div>${card}${card}</div>`;
      if (getComputedStyle(el).position === "static") el.style.position = "relative";
      el.append(sketch);
    });
    await shoot(page, "sunnah", { clip: { x: 92, y: 80, width: 932, height: 366 }, rings: [{ sel: "[data-sketch-search]", n: 2, side: "left" }] });
    const png = await page.screenshot();
    const card = await page.locator("[data-sketch-card]").boundingBox();
    await page.evaluate((base64) => {
      window.__REVAMP_MEMORY_CAPTURE__ = { base64, scale: 2, image: { width: 2048, height: 1400 }, outer: { x: 0, y: 0 }, inner: { x: 0, y: 0 } };
    }, png.toString("base64"));
    await page.locator('[data-view="sunnah"] [data-send-to-screen] button').click();
    await page.locator("[data-shot-overlay]").waitFor();
    await page.mouse.move(card.x - 8, card.y - 8);
    await page.mouse.down();
    await page.mouse.move(card.x + card.width + 8, card.y + card.height - 12, { steps: 5 });
    await page.mouse.up();
    await shoot(page, "sunnah-shot", { clip: { x: 92, y: 80, width: 932, height: 366 }, rings: [{ sel: "[data-shot-selection]", n: 4, side: "left" }, { sel: '[data-shot-action="present"]', n: 5, side: "left" }] });
  },
  async tablets() {
    const page = await open({ width: 1280, height: 1000 });
    await page.locator('[data-rail="settings"]').click();
    await page.locator('[data-card="tablets"] [data-field="remote-enabled"]').check();
    await page.locator("[data-address]").first().waitFor();
    await page.waitForTimeout(500);
    await page.locator('[data-card="tablets"]').evaluate((e) => e.scrollIntoView({ block: "center" }));
    await shoot(page, "tablets", { clip: '[data-card="tablets"]', rings: [{ sel: '[data-card="tablets"] label:has([data-field="remote-enabled"])', n: 2 }, { sel: '[data-card="tablets"] [data-qr], [data-card="tablets"] canvas, [data-card="tablets"] svg', n: 3 }] });
  },
};

try {
  for (let i = 0; ; i++) {
    try { await fetch(ORIGIN); break; } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 100)); }
  }
  const only = process.argv.slice(2);
  const run = Object.entries(shots).filter(([name]) => only.length === 0 || only.includes(name));
  const results = await Promise.allSettled(run.map(([, fn]) => fn()));
  results.forEach((r, i) => { if (r.status === "rejected") { console.error(run[i][0], String(r.reason).slice(0, 700)); process.exitCode = 1; } });
} finally {
  await browser.close();
  server.kill();
}
