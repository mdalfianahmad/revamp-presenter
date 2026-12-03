/**
 * Session 5 browser-test helpers: serve resource pages through the in-memory bridge of the
 * production bundle (`window.__REVAMP_MEMORY_PAGES__`, read by `fetchPage` in
 * `src/platform/memory.ts`), answer content-image requests locally, and open READ items.
 */
import type { Page } from "@playwright/test";
import { isMenu, type PageNode } from "../../src/config/schema";
import { seedConfig } from "../../src/config/seed";
import { jsonUrl, CONTENT_IMAGE_HOST } from "../../src/pages/url";
import { solidPngDataUrl } from "./png";

/** The seeded READ list items (Home, REVAMP, READ). */
export function readItems() {
  const revamp = seedConfig().resources.children.find((n) => n.id === "revamp")!;
  const read = isMenu(revamp) ? revamp.children.find((n) => n.id === "read") : undefined;
  if (!read || !isMenu(read)) throw new Error("seed has no READ list");
  return read.children;
}

/** The first seeded READ page item with `render: auto`. */
export function autoPageItem(): PageNode {
  return readItems().find((n) => n.type === "page" && ((n as PageNode).render ?? "auto") === "auto") as PageNode;
}

/** Before the page loads: the bundle's memory bridge answers the JSON form of `url` with `body`. */
export async function servePage(page: Page, url: string, body: string) {
  const table = { [jsonUrl(url)]: { status: 200, contentType: "application/json;charset=utf-8", body } };
  await page.addInitScript((t) => {
    (window as unknown as { __REVAMP_MEMORY_PAGES__?: unknown }).__REVAMP_MEMORY_PAGES__ = t;
  }, table);
}

/**
 * Content images are answered with a small PNG instead of going to the internet (the harness
 * blocks the internet). Returns the list of image URLs the page requested, in order.
 */
export async function serveContentImages(page: Page, rgb: [number, number, number] = [200, 40, 40]) {
  const png = Buffer.from(solidPngDataUrl(160, 90, rgb).split(",")[1], "base64");
  const requested: string[] = [];
  await page.route(`https://${CONTENT_IMAGE_HOST}/**`, (route) => {
    requested.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: png });
  });
  return requested;
}

/** From Home: REVAMP, READ, then the row with `label`. */
export async function openReadItem(page: Page, label: string) {
  await page.getByRole("button", { name: "REVAMP" }).click();
  await page.getByRole("button", { name: "READ" }).click();
  await page.locator(`[data-view="list"] [data-label="${label}"]`).click();
}
