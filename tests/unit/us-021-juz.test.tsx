// @vitest-environment jsdom
// US-021: juz mode. Juz boundaries come from data/quran-data.xml.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";
import { DATA_FILES } from "../../src/quran/files";
import { juzOf, juzVerses } from "../../src/quran/juz";
import { buildQuran } from "../../src/quran/loader";
import { realQuran, repoText, ROOT } from "./helpers/quran-data";
import { clickButton, enterQuran, inlineError, liveQuran, openQuranFromRail, openReadJuz, renderQuranShell, shownRefs } from "./helpers/quran-shell";

const ref = (v: { surah: number; ayah: number }) => `${v.surah}:${v.ayah}`;

/** Juz start points read straight from the XML text (independent of the app's parser). */
const xmlStarts = () => [...repoText(DATA_FILES.metadata).matchAll(/<juz index="(\d+)" sura="(\d+)" aya="(\d+)"/g)].map((m) => ({ surah: Number(m[2]), ayah: Number(m[3]) }));

describe("US-021 juz map", () => {
  test("US-021-AC1: juz n runs from its start in quran-data.xml to the verse before juz n+1's start; juz 30 runs to 114:6", () => {
    const q = realQuran();
    const all = q.bySurah.flat();
    const at = (r: { surah: number; ayah: number }) => all.findIndex((v) => v.surah === r.surah && v.ayah === r.ayah);
    const starts = xmlStarts();
    expect(starts).toHaveLength(30);
    for (let n = 1; n <= 30; n++) {
      const from = at(starts[n - 1]);
      const to = n < 30 ? at(starts[n]) : all.length;
      expect(juzVerses(q, n).map(ref), `juz ${n}`).toEqual(all.slice(from, to).map(ref));
    }
    expect(ref(juzVerses(q, 30).slice(-1)[0])).toBe("114:6");
  });

  test("US-021-AC2: juz 1 starts at 1:1, juz 2 at 2:142, juz 16 at 18:75, juz 30 at 78:1; the 30 juz hold 6,236 verses, none repeated or missing", () => {
    const q = realQuran();
    expect(ref(juzVerses(q, 1)[0])).toBe("1:1");
    expect(ref(juzVerses(q, 2)[0])).toBe("2:142");
    expect(ref(juzVerses(q, 16)[0])).toBe("18:75");
    expect(ref(juzVerses(q, 30)[0])).toBe("78:1");
    const joined = Array.from({ length: 30 }, (_, i) => juzVerses(q, i + 1)).flat().map(ref);
    expect(joined).toHaveLength(6236);
    expect(new Set(joined).size).toBe(6236);
    expect(joined).toEqual(q.bySurah.flat().map(ref));
    expect(juzOf(q, { surah: 2, ayah: 141 })).toBe(1);
    expect(juzOf(q, { surah: 2, ayah: 142 })).toBe(2);
    expect(juzOf(q, { surah: 114, ayah: 6 })).toBe(30);
  });

  test("US-021-AC3: the start points come from the metadata file: moving one there moves the juz", () => {
    const metadata = repoText(DATA_FILES.metadata).replace('<juz index="2" sura="2" aya="142" />', '<juz index="2" sura="2" aya="150" />');
    expect(metadata).toContain('aya="150"');
    const q = buildQuran({ text: repoText(DATA_FILES.text), translation: repoText(DATA_FILES.translation), metadata });
    expect(ref(juzVerses(q, 2)[0])).toBe("2:150");
    expect(ref(juzVerses(q, 1).slice(-1)[0])).toBe("2:149");
  });

  test("US-021-AC3: no juz start point is written as a literal in app code", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) files.push(p);
      }
    };
    walk(join(ROOT, "src"));
    const found: string[] = [];
    for (const { surah, ayah } of xmlStarts().filter((s) => s.ayah > 1)) {
      const patterns = [
        new RegExp(`\\b${surah}\\s*:\\s*${ayah}\\b`),
        new RegExp(`\\b${surah}\\s*,\\s*${ayah}\\b`),
        new RegExp(`surah:\\s*${surah}\\s*,\\s*ayah:\\s*${ayah}\\b`),
        new RegExp(`\\[\\s*${surah}\\s*,\\s*${ayah}\\s*\\]`),
      ];
      for (const f of files) {
        const text = readFileSync(f, "utf8");
        if (patterns.some((p) => p.test(text))) found.push(`${relative(ROOT, f)} ${surah}:${ayah}`);
      }
    }
    expect(found).toEqual([]);
  });

  test("US-021-AC4: sending a juz saves it as quran.lastJuz and juz mode later starts there; only viewing a juz does not save it", async () => {
    const shell = await renderQuranShell();
    await openReadJuz();
    expect(shownRefs()[0]).toBe("1:1");
    enterQuran("16");
    expect(shownRefs()[0]).toBe("18:75");
    // Viewed, not sent: nothing saved.
    await new Promise((r) => setTimeout(r, 20));
    expect(JSON.parse(shell.mem.files()["config.json"]).quran.lastJuz).toBe(1);
    clickButton("Send to screen");
    expect(liveQuran(shell.published)!.payload.verses[0]).toMatchObject({ surah: 18, ayah: 75 });
    await new Promise((r) => setTimeout(r, 20));
    expect(JSON.parse(shell.mem.files()["config.json"]).quran.lastJuz).toBe(16);
    // Juz mode opened again (READ item 7, and the view's own Juz button) starts at juz 16.
    shell.unmount();
    await renderQuranShell({ files: shell.mem.files() });
    await openReadJuz();
    expect(shownRefs()[0]).toBe("18:75");
    await openQuranFromRail();
    clickButton("Juz");
    expect(shownRefs()[0]).toBe("18:75");
  });

  test("US-021-AC5: a juz number applies on Enter; values outside 1 to 30 show Juz is 1 to 30 and change nothing", async () => {
    const shell = await renderQuranShell();
    await openReadJuz();
    enterQuran("30");
    expect(shownRefs()[0]).toBe("78:1");
    const before = shownRefs();
    for (const bad of ["0", "31", "300", "x", "2.5", ""]) {
      enterQuran(bad);
      expect(inlineError(), bad).toBe("Juz is 1 to 30");
      expect(shownRefs(), bad).toEqual(before);
    }
    expect(shell.mem.mutations.filter((m) => m === "configSave")).toHaveLength(0);
    enterQuran("2");
    expect(inlineError()).toBeNull();
    expect(shownRefs()[0]).toBe("2:142");
  });

  test("US-021-AC6: where a juz crosses into a new surah, the surah name is a heading before that surah's first verse", async () => {
    await renderQuranShell();
    await openReadJuz();
    enterQuran("30");
    const q = realQuran();
    const list = document.querySelector("[data-verse-list]")!;
    for (let s = 79; s <= 114; s++) {
      const heading = list.querySelector(`[data-surah-heading="${s}"]`);
      expect(heading, `heading ${s}`).not.toBeNull();
      expect(heading!.textContent).toContain(q.surahs[s - 1].tname);
      expect(heading!.textContent).toContain(q.surahs[s - 1].name);
      // The heading comes right before that surah's verse 1 (its basmalah line belongs to verse 1).
      const next = heading!.nextElementSibling!;
      const verse1 = next.matches(`[data-verse="${s}:1"]`) ? next : next.nextElementSibling!;
      expect(verse1.getAttribute("data-verse")).toBe(`${s}:1`);
    }
    // Within one surah there is no heading: juz 2 is all Al-Baqara.
    enterQuran("2");
    expect(list.querySelectorAll("[data-surah-heading]")).toHaveLength(0);
  });
});
