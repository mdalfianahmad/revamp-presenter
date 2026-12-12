/**
 * US-050-AC3 in Chromium and WebKit: the tablet page and everything it loads come from the
 * production bundle through the real tablet server (fixture program, `remote_fixture`), with
 * every other host blocked (tests/harness/fixtures.ts), and no request fails.
 * Also US-050-AC6 as a browser sees it: the page loads under the server's policy header.
 */
import { readdirSync, readFileSync } from "node:fs";
import { test, expect } from "../harness/fixtures";
import { TABLET_ORIGIN } from "../contract/origins";

test("US-050-AC3: GET / returns the tablet page, and the page and everything it loads come from the bundle through the server with no failed request", async ({ page, blocked, consoleErrors }) => {
  const failed: string[] = [];
  const loaded: string[] = [];
  page.on("requestfailed", (r) => failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    loaded.push(r.url());
    if (r.status() >= 400) failed.push(`${r.url()} ${r.status()}`);
  });
  const response = await page.goto(TABLET_ORIGIN + "/", { waitUntil: "load" });
  expect(response?.status()).toBe(200);
  expect(await response?.text()).toBe(readFileSync("dist/remote.html", "utf8"));
  await expect(page.locator("html")).toHaveAttribute("data-remote-shell", "ready");
  await page.waitForLoadState("networkidle");
  expect(failed).toEqual([]);
  expect(blocked).toEqual([]);
  expect(consoleErrors).toEqual([]);
  // Every request went to the tablet server, and each file it served is the bundle's own.
  expect(loaded.length).toBeGreaterThan(1);
  for (const url of loaded) expect(new URL(url).origin).toBe(TABLET_ORIGIN);
  for (const url of loaded.filter((u) => new URL(u).pathname.startsWith("/assets/"))) {
    const path = new URL(url).pathname;
    const served = await page.evaluate(async (p) => Array.from(new Uint8Array(await (await fetch(p)).arrayBuffer())), path);
    expect(Buffer.from(served).equals(readFileSync(`dist${path}`)), path).toBe(true);
  }
});

test("US-050-AC3: every file the tablet page can load (scripts, styles, fonts, logos) is served from the bundle byte for byte", async ({ request }) => {
  const names = readdirSync("dist/assets");
  for (const kind of [/\.js$/, /\.css$/, /\.woff2?$/, /\.png$/]) expect(names.some((n) => kind.test(n)), String(kind)).toBe(true);
  for (const name of names) {
    const r = await request.get(`${TABLET_ORIGIN}/assets/${name}`);
    expect(r.status(), name).toBe(200);
    expect(r.headers()["x-content-type-options"], name).toBe("nosniff");
    expect(Buffer.from(await r.body()).equals(readFileSync(`dist/assets/${name}`)), name).toBe(true);
  }
  // The host and audience pages and the data files are not the tablet page's files.
  for (const path of ["/index.html", "/audience.html", "/remote.html", "/data/quran-data.xml"]) expect((await request.get(TABLET_ORIGIN + path)).status(), path).toBe(404);
});

test("US-050-AC6: the tablet page carries the policy header and loads under it with no violation", async ({ page, consoleErrors }) => {
  const violations: string[] = [];
  await page.exposeFunction("reportViolation", (v: string) => violations.push(v));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => (window as unknown as { reportViolation(v: string): void }).reportViolation(`${e.violatedDirective} ${e.blockedURI}`)));
  const response = await page.goto(TABLET_ORIGIN + "/");
  const headers = response!.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  const policy = headers["content-security-policy"];
  expect(policy).toContain("script-src 'self'");
  expect(policy).toContain("img-src 'self' data: blob:");
  await expect(page.locator("html")).toHaveAttribute("data-remote-shell", "ready");
  // A script from anywhere else is refused by the policy.
  await page.evaluate(() => {
    const s = document.createElement("script");
    s.src = "http://127.0.0.1:4173/assets/not-the-tablet-origin.js";
    document.head.appendChild(s);
  });
  await expect.poll(() => violations.length).toBeGreaterThan(0);
  expect(violations[0]).toMatch(/^script-src/);
  expect(consoleErrors.filter((e) => !/Content Security Policy|Refused to load/i.test(e))).toEqual([]);
});
