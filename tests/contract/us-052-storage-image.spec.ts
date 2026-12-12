// Contract (US-004-AC6 rule, for US-052-AC14): `sessionStorage` survives `location.reload()`
// (the reload rule's time stamp), and an image started with `new Image().src` is fetched once and
// then drawn from the cache by an `<img>` of the same address (a page turn does not wait), on an
// `/asset/` answer that is `immutable`. Both engines.
import { test, expect } from "../harness/tablet";
import { solidPngDataUrl } from "../harness/png";

test("US-052-AC14: sessionStorage keeps a value across location.reload (contract)", async ({ page, tablet }) => {
  await page.goto(tablet.origin + "/");
  await page.evaluate(() => window.sessionStorage.setItem("contract-stamp", "12345"));
  await page.reload();
  expect(await page.evaluate(() => window.sessionStorage.getItem("contract-stamp"))).toBe("12345");
});

test("US-052-AC14: an image fetched ahead with new Image() is not fetched again when an <img> draws it (contract)", async ({ page, tablet }) => {
  const png = solidPngDataUrl(40, 30, [10, 120, 200]);
  await tablet.publish({ marker: "preload", image: png });
  await page.goto(tablet.origin + "/");
  const path = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const s = new EventSource("/stream");
        s.onmessage = (e) => {
          s.close();
          resolve(JSON.parse(e.data).view.image);
        };
      }),
  );
  expect(path).toMatch(/^\/asset\/[0-9a-f]{64}$/);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(path)) requests.push(r.url());
  });
  await page.evaluate((p) => new Promise<void>((resolve, reject) => {
    const img = new Image();
    (window as unknown as { __held: HTMLImageElement }).__held = img;
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("image failed"));
    img.src = p;
  }), path);
  expect(requests).toHaveLength(1);
  await page.evaluate((p) => new Promise<void>((resolve) => {
    const img = document.createElement("img");
    img.onload = () => resolve();
    img.src = p;
    document.body.append(img);
  }), path);
  expect(requests).toHaveLength(1);
});
