// Contract (US-004-AC6 rule, for US-052-AC14): `EventSource` reads the tablet server's stream in both
// engines. What the page relies on (`src/platform/remote.ts`): `open` fires, `message` carries one
// event's text exactly, `error` fires when the server goes away or is not there, and `close()`
// stops it. The page does its own retry (a new source after 2 s), so the browser's built-in
// reconnect is not relied on. Against session 26's real server program (tests/harness/tablet.ts).
import { test, expect } from "../harness/tablet";

test("US-052-AC14: EventSource opens the stream, delivers each event's text exactly, and reports a lost server as an error (contract)", async ({ page, tablet, consoleErrors }) => {
  await tablet.publish({ marker: "contract-one", text: "  بِسْمِ ٱللَّهِ  " }, { width: 1920, height: 1080 });
  await page.goto(tablet.origin + "/robots.txt-not-there").catch(() => {});
  await page.goto(tablet.origin + "/");
  const log = await page.evaluate(async () => {
    const out: string[] = [];
    const source = new EventSource("/stream");
    source.onopen = () => out.push("open");
    source.onmessage = (e) => out.push("message:" + e.data);
    source.onerror = () => out.push("error:" + source.readyState);
    (window as unknown as { __source: EventSource; __log: string[] }).__source = source;
    (window as unknown as { __log: string[] }).__log = out;
    await new Promise((r) => setTimeout(r, 500));
    return [...out];
  });
  expect(log[0]).toBe("open");
  expect(log).toHaveLength(2);
  const event = JSON.parse(log[1].slice("message:".length));
  expect(event).toMatchObject({ view: { marker: "contract-one", text: "  بِسْمِ ٱللَّهِ  " }, stage: { width: 1920, height: 1080 }, build: "0.0.0-fixture" });
  // The server goes away: the browser reports an error.
  await tablet.stop();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __log: string[] }).__log.some((l) => l.startsWith("error:")))).toBe(true);
  // Closing it ends it for good: after the server is back, nothing more arrives on this source.
  await page.evaluate(() => (window as unknown as { __source: EventSource }).__source.close());
  await tablet.start();
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as unknown as { __log: string[] }).__log.filter((l) => l.startsWith("message:")).length)).toBe(1);
  expect(consoleErrors.filter((e) => !/EventSource|stream|ERR_|Failed to load|Load failed|net::/i.test(e))).toEqual([]);
});

test("US-052-AC14: a new EventSource after the server is back receives the current state as its first event (contract)", async ({ page, tablet }) => {
  await tablet.publish({ marker: "before" });
  await page.goto(tablet.origin + "/");
  await tablet.stop();
  await tablet.start();
  await tablet.publish({ marker: "after" }, { width: 1280, height: 720 });
  const first = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const s = new EventSource("/stream");
        s.onmessage = (e) => {
          s.close();
          resolve(e.data);
        };
      }),
  );
  expect(JSON.parse(first)).toMatchObject({ view: { marker: "after" }, stage: { width: 1280, height: 720 } });
});

test("US-052-AC14: a stream address that answers 404 is an error and the source closes (contract)", async ({ page, tablet }) => {
  await page.goto(tablet.origin + "/");
  const state = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const s = new EventSource("/no-such-stream");
        s.onerror = () => resolve(s.readyState);
      }),
  );
  expect(state).toBe(2);
});
