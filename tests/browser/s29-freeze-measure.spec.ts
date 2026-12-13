/**
 * S29-freeze: measurement harness, not a criterion test. Skipped unless `S29_MEASURE=1`:
 *
 *     S29_MEASURE=1 npx playwright test tests/browser/s29-freeze-measure.spec.ts --project=chromium --reporter=line
 *
 * The real tablet page from the worker's own tablet server (session 26's fixture program, a debug
 * build) in Chromium. A realistic sequence is published at presenter speed through the fixture's
 * control port (slides with cached data URLs, a 20-page PDF, Quran pages), then a fast burst.
 * Recorded per publish: publish to the event arriving in the page (EventSource `message`), and
 * publish to the page's DOM showing a change. Both clocks are `performance.timeOrigin + now()` on
 * the same machine. Printed as p50/p95/max; NOTES.md (S29) holds the numbers before and after.
 */
import { test, expect, type Tablet } from "../harness/tablet";
import { quranView } from "../harness/tablet-views";
import { solidPngDataUrl } from "../harness/png";
import type { Page } from "@playwright/test";

test.skip(!process.env.S29_MEASURE, "measurement harness: run with S29_MEASURE=1");

const big = (n: number) => solidPngDataUrl(1600, 900, [(37 * n) % 256, (90 + 51 * n) % 256, (200 - 29 * n + 512) % 256]);
const wrap = (live: unknown) => ({ audience: "live", live, keyboard: "on", idleScreen: "revamp" });
const DECK = Array.from({ length: 12 }, (_, i) => big(i));
const PAGES = Array.from({ length: 20 }, (_, i) => big(i + 40));
const slides = (index: number) => wrap({ kind: "slides", title: "S", payload: { images: DECK.map((_, i) => `https://example.invalid/s-${i}.png`), sources: DECK, index } });
const pdf = (page: number) => wrap({ kind: "pdf", title: "P", payload: { slot: "remind", pageCount: PAGES.length, page, pages: PAGES } });

const now = () => performance.timeOrigin + performance.now();
const pct = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.round((v.length - 1) * p)];
const line = (name: string, v: number[]) => `${name}: n=${v.length} p50=${pct(v, 0.5).toFixed(1)}ms p95=${pct(v, 0.95).toFixed(1)}ms max=${Math.max(...v).toFixed(1)}ms`;

async function open(page: Page, tablet: Tablet) {
  await page.addInitScript(() => {
    const w = window as unknown as { __events: number[]; __dom: number[] };
    w.__events = [];
    w.__dom = [];
    const Real = window.EventSource;
    class Timed extends Real {
      constructor(url: string | URL, init?: EventSourceInit) {
        super(url, init);
        this.addEventListener("message", () => w.__events.push(performance.timeOrigin + performance.now()));
      }
    }
    window.EventSource = Timed as typeof EventSource;
    new MutationObserver(() => w.__dom.push(performance.timeOrigin + performance.now())).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(tablet.origin + "/");
  await tablet.publish(slides(0), { width: 1920, height: 1080 });
  await expect(page.locator("[data-remote-stage]")).toBeVisible();
}

/** Publish each state `gap` ms apart; then, per publish, the first event and DOM change after it. */
async function run(page: Page, tablet: Tablet, states: unknown[], gap: number) {
  await page.evaluate(() => {
    const w = window as unknown as { __events: number[]; __dom: number[] };
    w.__events = [];
    w.__dom = [];
  });
  const sent: number[] = [];
  for (const s of states) {
    sent.push(now());
    await tablet.publish(s, { width: 1920, height: 1080 });
    await page.waitForTimeout(gap);
  }
  await page.waitForTimeout(1500);
  const { events, dom } = await page.evaluate(() => {
    const w = window as unknown as { __events: number[]; __dom: number[] };
    return { events: w.__events, dom: w.__dom };
  });
  const toEvent = sent.map((t, i) => (events[i] ?? Infinity) - t);
  const toDom = sent.map((t, i) => (dom.find((d) => d >= (events[i] ?? Infinity)) ?? Infinity) - t);
  return { toEvent, toDom, events: events.length, domChanges: dom.length };
}

test("S29-freeze: measurement of publish to event to DOM on the real tablet page", async ({ page, tablet }) => {
  test.setTimeout(240_000);
  await open(page, tablet);
  const report: string[] = [];
  for (const [name, states, gap] of [
    ["slides 12 cached", Array.from({ length: 12 }, (_, i) => slides(i)), 300],
    ["pdf 20 pages", Array.from({ length: 20 }, (_, i) => pdf(i + 1)), 300],
    ["quran pages", Array.from({ length: 20 }, (_, i) => quranView(i % 3)), 300],
  ] as const) {
    const r = await run(page, tablet, states as unknown[], gap);
    report.push(`${name} · ${line("publish to event", r.toEvent)} · ${line("publish to DOM", r.toDom)}`);
  }
  const burst = await run(page, tablet, Array.from({ length: 20 }, (_, i) => pdf(i + 1)), 15);
  report.push(`pdf burst 20 at 15 ms · events ${burst.events} · DOM mutation records ${burst.domChanges} · ${line("publish to event", burst.toEvent)}`);
  for (const r of report) console.log("S29 measure (browser) · " + r);
});
