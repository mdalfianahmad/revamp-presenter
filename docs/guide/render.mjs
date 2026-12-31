/**
 * Turns guide.html into the files to share: one tall PNG (WhatsApp, Telegram) and an A4 PDF (print).
 *   node docs/guide/render.mjs
 * The install link is the newest release's page, taken from the app's own update address, so the
 * code never goes out of date with a new version. The finished picture's code is read back as a check.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import jsQRModule from "jsqr";
import qrcode from "qrcode-generator";

const HERE = dirname(fileURLToPath(import.meta.url));
const NAME = "Revamp-Presenter-guide";
const jsQR = jsQRModule.default ?? jsQRModule;
const FEED = JSON.parse(readFileSync(join(HERE, "../../src-tauri/tauri.conf.json"), "utf8")).plugins.updater.endpoints[0];
const INSTALL = new URL("..", FEED).href.replace(/\/$/, "");
if (!INSTALL.endsWith("/releases/latest")) throw new Error(`not the newest release's page: ${INSTALL}`);
const qr = qrcode(0, "M");
qr.addData(INSTALL);
qr.make();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 1754 }, deviceScaleFactor: 1.5 });
  await page.goto(pathToFileURL(join(HERE, "guide.html")).href);
  await page.evaluate(({ svg, url }) => {
    for (const a of document.querySelectorAll("[data-install-qr]")) a.innerHTML = svg;
    for (const a of document.querySelectorAll("[data-install-link]")) a.textContent = url.replace("https://", "");
    for (const a of document.querySelectorAll("[data-install-qr], [data-install-link]")) a.href = url;
  }, { svg: qr.createSvgTag({ cellSize: 8, margin: 32, scalable: true }), url: INSTALL });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: "print" });
  const problems = await page.evaluate(() => [
    ...[...document.images].filter((i) => !i.naturalWidth).map((i) => `missing image ${i.src}`),
    ...[...document.querySelectorAll(".sheet")].flatMap((s, i) => {
      const over = s.scrollHeight - s.clientHeight;
      return over > 0 ? [`sheet ${i + 1} overflows by ${over}px`] : [];
    }),
  ]);
  if (problems.length) throw new Error(problems.join("\n"));
  await page.emulateMedia({ media: "screen" });
  await page.screenshot({ path: join(HERE, `${NAME}.png`), fullPage: true });
  const shot = (await page.locator("[data-install-qr]").screenshot()).toString("base64");
  const { data, width, height } = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    return { data: [...context.getImageData(0, 0, image.width, image.height).data], width: image.width, height: image.height };
  }, shot);
  const read = jsQR(Uint8ClampedArray.from(data), width, height)?.data;
  if (read !== INSTALL) throw new Error(`the install code reads "${read}", expected ${INSTALL}`);
  console.log(`install code: ${read}`);
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path: join(HERE, `${NAME}.pdf`), width: "1240px", height: "1754px", printBackground: true });
} finally {
  await browser.close();
}
