// US-019: the loader yields the stored text exactly (AC2, AC3, AC4) and keeps only the used columns (AC6).
import { describe, expect, test } from "vitest";
import { parseCsv } from "../../src/quran/csv";
import { DATA_FILES } from "../../src/quran/files";
import { buildQuran, loadQuran, QuranDataError } from "../../src/quran/loader";
import { parseMetadata } from "../../src/quran/metadata";
import { parseTranslation } from "../../src/quran/translation";
import { bundledFiles, realQuran, repoBytes, repoText } from "./helpers/quran-data";

const enc = new TextEncoder();
const bytesEqual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Split raw bytes at a byte sequence (no decoding). */
function splitBytes(bytes: Uint8Array, sep: number[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  let start = 0;
  for (let i = 0; i <= bytes.length - sep.length; i++) {
    if (sep.every((b, j) => bytes[i + j] === b)) {
      out.push(bytes.subarray(start, i));
      start = i + sep.length;
      i += sep.length - 1;
    }
  }
  out.push(bytes.subarray(start));
  return out;
}

describe("US-019 loader", () => {
  test("US-019-AC2: the loader yields 6,236 verses across 114 surahs, each surah's count equal to its ayas in quran-data.xml", () => {
    const q = realQuran();
    expect(q.total).toBe(6236);
    expect(q.bySurah).toHaveLength(114);
    expect(q.bySurah.flat()).toHaveLength(6236);
    // `ayas` read here straight from the XML text, independently of the loader's parser.
    const xml = repoText(DATA_FILES.metadata);
    const ayas = [...xml.matchAll(/<sura index="(\d+)" ayas="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(ayas).toHaveLength(114);
    for (const [index, count] of ayas) {
      expect(q.bySurah[index - 1], `surah ${index}`).toHaveLength(count);
      expect(q.bySurah[index - 1].map((v) => v.ayah)).toEqual(Array.from({ length: count }, (_, i) => i + 1));
      expect(q.bySurah[index - 1].every((v) => v.surah === index)).toBe(true);
    }
  });

  test("US-019-AC3: every Arabic string equals its CSV cell byte for byte, and every English string the text after the second | of its line", () => {
    const q = realQuran();
    const csvLines = splitBytes(repoBytes(DATA_FILES.text), [0x0d, 0x0a]);
    expect(new TextDecoder().decode(csvLines[0])).toBe("surah,ayah,arabic_tanzil_uthmani,transliteration,english_saheeh_brackets_removed,english_saheeh_with_brackets");
    const verses = q.bySurah.flat();
    verses.forEach((v, i) => {
      // Line i + 1 starts with `surah,ayah,` then the Arabic cell (never quoted in this file) then a comma.
      const expected = enc.encode(`${v.surah},${v.ayah},${v.arabic},`);
      expect(bytesEqual(csvLines[i + 1].subarray(0, expected.length), expected), `${v.surah}:${v.ayah} arabic`).toBe(true);
    });
    const enLines = splitBytes(repoBytes(DATA_FILES.translation), [0x0a]).filter((l) => l.length > 0 && l[0] !== 0x23);
    expect(enLines).toHaveLength(verses.length);
    verses.forEach((v, i) => {
      const line = enLines[i];
      const first = line.indexOf(0x7c);
      const second = line.indexOf(0x7c, first + 1);
      expect(new TextDecoder().decode(line.subarray(0, second))).toBe(`${v.surah}|${v.ayah}`);
      expect(bytesEqual(line.subarray(second + 1), enc.encode(v.translation)), `${v.surah}:${v.ayah} english`).toBe(true);
    });
  });

  test("US-019-AC3: the CSV parser reads quoted cells with commas, doubled quotes and line breaks exactly", () => {
    const text = 'a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"two\r\nlines",\r\n3,plain,last';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["1", "x, y", 'say "hi"'],
      ["2", "two\r\nlines", ""],
      ["3", "plain", "last"],
    ]);
    // A real row of the file: the English cells hold commas inside quotes; the Arabic cell is the third.
    const row = parseCsv(repoText(DATA_FILES.text))[1];
    expect(row).toHaveLength(6);
    expect(row[4]).toBe("In the name of Allah, the Entirely Merciful, the Especially Merciful");
  });

  test("US-019-AC4: empty lines and lines starting with # in en.sahih.txt are not verses", () => {
    const text = "1|1|One.\n\n# 1|2|comment that looks like a verse\n1|2|Two | with a bar.\n#\n\n#  Name: Saheeh International\n";
    const map = parseTranslation(text);
    expect([...map.entries()]).toEqual([
      ["1:1", "One."],
      ["1:2", "Two | with a bar."],
    ]);
    const real = parseTranslation(repoText(DATA_FILES.translation));
    expect(real.size).toBe(6236);
    for (const value of real.values()) expect(value.startsWith("#")).toBe(false);
    expect([...real.values()].some((v) => v.includes("Saheeh International"))).toBe(false);
    expect(realQuran().bySurah[113].map((v) => v.translation)).toEqual(repoText(DATA_FILES.translation).split("\n").filter((l) => l.startsWith("114|")).map((l) => l.slice(4 + l.slice(4).indexOf("|") + 1)));
  });

  test("US-019-AC6: a loaded verse holds only surah, ayah, the Arabic column and the en.sahih.txt text", () => {
    const q = realQuran();
    for (const v of q.bySurah.flat()) expect(Object.keys(v).sort()).toEqual(["arabic", "ayah", "surah", "translation"]);
    // 1:2 differs between the CSV's English columns and en.sahih.txt: the loader holds en.sahih.txt.
    const row = parseCsv(repoText(DATA_FILES.text))[2];
    const v = q.bySurah[0][1];
    expect(v.arabic).toBe(row[2]);
    expect([row[3], row[4], row[5]]).not.toContain(v.translation);
    expect(v.translation).toBe("[All] praise is [due] to Allah, Lord of the worlds -");
  });

  test("US-019-AC2: metadata parse gives 114 surahs with names and 30 juz start points", () => {
    const meta = parseMetadata(repoText(DATA_FILES.metadata));
    expect(meta.surahs).toHaveLength(114);
    expect(meta.surahs[5]).toEqual({ index: 6, ayas: 165, name: "الأنعام", tname: "Al-An'aam" });
    expect(meta.juz).toHaveLength(30);
  });

  test("US-019-AC2: a verse count that does not match the metadata is refused", () => {
    const text = repoText(DATA_FILES.text);
    const cut = text.indexOf("\r\n114,6,");
    const short = text.slice(0, cut + 2);
    expect(() => buildQuran({ text: short, translation: repoText(DATA_FILES.translation), metadata: repoText(DATA_FILES.metadata) })).toThrow(QuranDataError);
  });

  test("US-019-AC3: loadQuran reads the bytes through the given reader and decodes them strictly", async () => {
    const files = bundledFiles();
    const q = await loadQuran(async (p) => files[p]);
    expect(q.total).toBe(6236);
    // Invalid UTF-8 is refused, never replaced.
    const broken = new Uint8Array(files[DATA_FILES.translation]);
    broken[10] = 0xff;
    await expect(loadQuran(async (p) => (p === DATA_FILES.translation ? broken : files[p]))).rejects.toThrow(QuranDataError);
    await expect(
      loadQuran(async (p) => {
        if (p === DATA_FILES.metadata) throw new Error("BUNDLE-MISSING: no such bundled file");
        return files[p];
      }),
    ).rejects.toThrow(QuranDataError);
  });
});
