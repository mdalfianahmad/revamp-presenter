// US-044-AC3: the app's resources include the three data files, the Tanzil notice, the logos and
// the fonts. Tauri packs two things into the app: the production web bundle (`frontendDist`,
// built by `npm run build` before this runs) and `bundle.resources`. This lists both and checks
// each item is in them, byte for byte where the repo holds the original, and that the bundle
// serves it.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";
import { expect, test } from "../harness/fixtures";

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

interface TauriConf {
  build: { frontendDist: string };
  bundle: { resources: Record<string, string> };
}

/** Every file Tauri puts in the app: the web bundle (path inside it) and the resources (target path). */
function bundleListing() {
  const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as TauriConf;
  const dist = resolve("src-tauri", conf.build.frontendDist);
  const web = walk(dist).map((p) => ({ path: relative(dist, p).split("\\").join(posix.sep), file: p }));
  const resources = Object.entries(conf.bundle.resources).map(([source, target]) => ({ path: target, file: resolve("src-tauri", source) }));
  return { web, resources };
}

const DATA_FILES = ["quran_tanzil_uthmani_saheeh_2026-12-03.csv", "en.sahih.txt", "quran-data.xml"];
const LOGOS = ["revamp.png", "relite.png", "btb.png"];
const FONTS = ["scheherazade-new", "dm-sans", "cormorant-garamond"];

test("US-044-AC3: the bundle resources hold the three data files, the notice, the logos and the fonts", async ({ page }) => {
  const { web, resources } = bundleListing();
  const all = [...web, ...resources];
  expect(web.length).toBeGreaterThan(10);

  // The three data files and the notice: packed as resources and in the web bundle, identical to data/.
  for (const name of [...DATA_FILES, "TANZIL_NOTICE.txt"]) {
    const original = sha(readFileSync(join("data", name)));
    const resource = resources.find((r) => r.path === `data/${name}`);
    expect(resource, `resource data/${name}`).toBeDefined();
    expect(sha(readFileSync(resource!.file)), `resource data/${name} is the original`).toBe(original);
    const inWeb = web.find((w) => w.path === `data/${name}`);
    expect(inWeb, `web bundle data/${name}`).toBeDefined();
    expect(sha(readFileSync(inWeb!.file))).toBe(original);
  }

  // The three logos: present byte for byte (the bundler renames them with a hash).
  for (const logo of LOGOS) {
    const original = sha(readFileSync(join("assets/logos", logo)));
    const found = all.filter((f) => f.path.endsWith(".png") && sha(readFileSync(f.file)) === original);
    expect(found.length, `logo ${logo} in the bundle`).toBeGreaterThan(0);
  }

  // The three font families: woff2 files in the bundle, referenced by its stylesheets.
  const css = web.filter((w) => w.path.endsWith(".css")).map((w) => readFileSync(w.file, "utf8")).join("\n");
  for (const family of FONTS) {
    const files = web.filter((w) => posix.basename(w.path).startsWith(`${family}-`) && w.path.endsWith(".woff2"));
    expect(files.length, `${family} woff2 files`).toBeGreaterThan(0);
    for (const f of files) expect(css, `${f.path} is used by the stylesheet`).toContain(posix.basename(f.path));
  }

  // The bundle serves each of them (same origin; the fixtures block every other host).
  const served = [
    ...DATA_FILES.map((n) => `/data/${n}`),
    "/data/TANZIL_NOTICE.txt",
    ...web.filter((w) => w.path.endsWith(".png") || w.path.endsWith(".woff2")).slice(0, 12).map((w) => `/${w.path}`),
  ];
  await page.goto("/");
  for (const url of served) {
    const status = await page.evaluate(async (u) => (await fetch(u)).status, url);
    expect(status, url).toBe(200);
  }
});
