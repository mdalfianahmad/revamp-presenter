/**
 * Turns guide.html into the files to share: one tall PNG (WhatsApp, Telegram) and an A4 PDF (print).
 *   node docs/guide/render.mjs
 */
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const NAME = "Revamp-Presenter-guide";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 1754 }, deviceScaleFactor: 1.5 });
  await page.goto(pathToFileURL(join(HERE, "guide.html")).href);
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
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path: join(HERE, `${NAME}.pdf`), width: "1240px", height: "1754px", printBackground: true });
} finally {
  await browser.close();
}
