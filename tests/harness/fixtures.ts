/**
 * Shared Playwright harness. Every browser and contract test imports `test` and `expect` from here.
 *
 * - All network requests are blocked except to the local preview servers (127.0.0.1).
 *   Blocked URLs are recorded in `blocked` so a test can assert nothing tried to leave.
 * - Console errors and uncaught page errors are recorded in `consoleErrors`.
 */
import { test as base, expect, type Page } from "@playwright/test";

export const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
export const FONT_CDN_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

type Harness = {
  blocked: string[];
  consoleErrors: string[];
};

export const test = base.extend<Harness>({
  blocked: [
    async ({ page }, use) => {
      const blocked: string[] = [];
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.protocol === "data:" || url.protocol === "blob:" || LOCAL_HOSTS.has(url.hostname)) {
          return route.continue();
        }
        blocked.push(url.href);
        return route.abort("blockedbyclient");
      });
      await use(blocked);
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      page.on("pageerror", (err) => errors.push(String(err)));
      await use(errors);
    },
    { auto: true },
  ],
});

export { expect };

/** Selectors for anything that belongs to the host UI and must never appear on the audience page. */
export const HOST_UI_SELECTOR =
  'button, input, textarea, select, [role="button"], [role="textbox"], [contenteditable=""], [contenteditable="true"], nav, header, [data-host-ui]';

export async function openAudience(page: Page) {
  await page.goto("/audience.html");
  await page.locator('[data-audience-root]').waitFor();
}
