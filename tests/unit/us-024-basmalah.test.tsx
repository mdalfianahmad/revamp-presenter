// @vitest-environment jsdom
// US-024: the basmalah line is the first four space-separated words of the stored verse 1, shown
// on its own line; nothing is retyped and joining the parts gives the stored string back.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { ShellApp } from "../../src/app/shell/ShellApp";
import { createMemoryBridge } from "../../src/platform/memory";
import { splitBasmalah } from "../../src/quran/basmalah";
import { bundledFiles, realQuran, ROOT } from "./helpers/quran-data";
import { configText, FIXED_CLOCK } from "./helpers/render-shell";
import { clickButton, enterQuran, openQuranFromRail, renderQuranShell, verseItem } from "./helpers/quran-shell";

const WITH_LINE = Array.from({ length: 114 }, (_, i) => i + 1).filter((s) => s !== 1 && s !== 9);

/**
 * The same shell `renderQuranShell({ edit: (c) => (c.quran.textMode = "ar") })` renders (the
 * shipped `ShellApp` on the in-memory bridge with the real bundled files and the fixed clock),
 * opened from the rail once for the whole block. It is mounted with its own React root, not
 * Testing Library's `render`, because the shared `afterEach` cleanup unmounts every `render`
 * after each test; this root lives until `afterAll`.
 */
function sharedQuranShell() {
  let root: Root | undefined;
  let container: HTMLElement | undefined;
  beforeAll(async () => {
    const mem = createMemoryBridge(null, { files: { "config.json": configText((c) => (c.quran.textMode = "ar")) }, bundled: bundledFiles() });
    await mem.audience.onPresenting(() => undefined);
    container = document.body.appendChild(document.createElement("div"));
    const r = createRoot(container);
    root = r;
    await act(async () => r.render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} onReady={() => undefined} />));
    await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
    await openQuranFromRail();
  });
  afterAll(() => {
    act(() => root?.unmount());
    container?.remove();
  });
}

/** The first four space-separated words, found here independently of the app. */
function firstFourWords(text: string): { head: string; tail: string } {
  const words = text.split(" ");
  return { head: words.slice(0, 4).join(" "), tail: words.slice(4).join(" ") };
}

describe("US-024 basmalah line", () => {
  // US-024-AC1 and AC2 check all 112 surahs on screen. Each surah is its own test case over one
  // shell per block, opened once in `beforeAll` (S15, ruling E2: one test used to do all 112
  // whole-surah renders and ran past the 5 s budget on CI). The checks per surah are unchanged.
  describe("US-024-AC1: for each of the 112 surahs other than 1 and 9, verse 1 shows its first four words as a separate line above and the rest as verse 1", () => {
    sharedQuranShell();

    test("US-024-AC1: the cases cover the 112 surahs other than 1 and 9", () => {
      expect(WITH_LINE).toHaveLength(112);
    });

    test.each(WITH_LINE)("US-024-AC1: surah %i", (s) => {
      const q = realQuran();
      enterQuran(String(s));
      const stored = q.bySurah[s - 1][0].arabic;
      const { head, tail } = firstFourWords(stored);
      const item = verseItem(`${s}:1`)!;
      const line = item.querySelector('[data-part="basmalah"]')!;
      const verse = item.querySelector('[data-part="arabic"]')!;
      expect(line?.textContent, `surah ${s}`).toBe(head);
      expect(verse.textContent, `surah ${s}`).toBe(tail);
      expect(line.compareDocumentPosition(verse) & Node.DOCUMENT_POSITION_FOLLOWING, `surah ${s}`).toBeTruthy();
      // Only verse 1 has a line.
      expect(document.querySelectorAll('[data-verse-list] [data-part="basmalah"]'), `surah ${s}`).toHaveLength(1);
    });
  });

  describe("US-024-AC2: for each of the 112 surahs, the basmalah line, one space and the remainder equal the stored verse 1 byte for byte", () => {
    const enc = new TextEncoder();

    test("US-024-AC2: the stored verse 1 of each of the 112 surahs splits into the line, one space and the remainder", () => {
      const q = realQuran();
      for (const s of WITH_LINE) {
        const v = q.bySurah[s - 1][0];
        const split = splitBasmalah(v)!;
        expect(split, `surah ${s}`).not.toBeNull();
        expect(enc.encode(`${split.basmalah} ${split.rest}`), `surah ${s}`).toEqual(enc.encode(v.arabic));
      }
    });

    // And as shown on screen.
    describe("as shown on screen", () => {
      sharedQuranShell();

      test.each(WITH_LINE)("US-024-AC2: surah %i as shown on screen", (s) => {
        const q = realQuran();
        enterQuran(String(s));
        const item = verseItem(`${s}:1`)!;
        const shown = `${item.querySelector('[data-part="basmalah"]')!.textContent} ${item.querySelector('[data-part="arabic"]')!.textContent}`;
        expect(enc.encode(shown), `surah ${s}`).toEqual(enc.encode(q.bySurah[s - 1][0].arabic));
      });
    });
  });

  test("US-024-AC3: the line shows the stored words of that surah, including the other spelling in 95 and 97; no basmalah string is written in app code", async () => {
    const q = realQuran();
    const line = (s: number) => splitBasmalah(q.bySurah[s - 1][0])!.basmalah;
    expect(line(95)).toBe(firstFourWords(q.bySurah[94][0].arabic).head);
    expect(line(97)).toBe(firstFourWords(q.bySurah[96][0].arabic).head);
    expect(line(95)).not.toBe(line(2));
    expect(line(97)).not.toBe(line(2));
    await renderQuranShell({ edit: (c) => (c.quran.lastSurah = 95) });
    await openQuranFromRail();
    expect(verseItem("95:1")!.querySelector('[data-part="basmalah"]')!.textContent).toBe(line(95));
    // No retyped or shared basmalah in the source: none of the stored lines, nor the first word.
    const lines = new Set(WITH_LINE.map(line));
    const words = new Set([...lines].map((l) => l.split(" ")[0]));
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|css)$/.test(name)) {
          const text = readFileSync(p, "utf8");
          for (const w of [...lines, ...words, "بسم", "بِسْمِ"]) if (text.includes(w)) offenders.push(`${relative(ROOT, p)}: ${w}`);
        }
      }
    };
    walk(join(ROOT, "src"));
    expect(offenders).toEqual([]);
  });

  test("US-024-AC4: surah 1 verse 1 shows as verse 1 with no separate line; surah 9 shows no basmalah line", async () => {
    const q = realQuran();
    expect(splitBasmalah(q.bySurah[0][0])).toBeNull();
    expect(splitBasmalah(q.bySurah[8][0])).toBeNull();
    await renderQuranShell();
    await openQuranFromRail();
    expect(verseItem("1:1")!.querySelector('[data-part="arabic"]')!.textContent).toBe(q.bySurah[0][0].arabic);
    expect(verseItem("1:1")!.querySelector("[data-ref]")!.textContent).toBe("1:1");
    expect(document.querySelector('[data-verse-list] [data-part="basmalah"]')).toBeNull();
    enterQuran("9");
    expect(verseItem("9:1")!.querySelector('[data-part="arabic"]')!.textContent).toBe(q.bySurah[8][0].arabic);
    expect(document.querySelector('[data-verse-list] [data-part="basmalah"]')).toBeNull();
    // Verse 2 of a surah never gets a line.
    expect(splitBasmalah(q.bySurah[1][1])).toBeNull();
  });

  test("US-024-AC5: the basmalah line has no verse number and no English text under it", async () => {
    await renderQuranShell({ edit: (c) => (c.quran.lastSurah = 2) });
    await openQuranFromRail();
    const item = verseItem("2:1")!;
    const line = item.querySelector('[data-part="basmalah"]')!;
    expect(line.querySelector("[data-ref]")).toBeNull();
    expect(line.textContent).not.toMatch(/[0-9]/);
    // The only English in the item is verse 1's own, after the remainder, and only one reference.
    expect(item.querySelectorAll('[data-part="translation"]')).toHaveLength(1);
    expect(item.querySelectorAll("[data-ref]")).toHaveLength(1);
    const en = item.querySelector('[data-part="translation"]')!;
    const rest = item.querySelector('[data-part="arabic"]')!;
    expect(rest.compareDocumentPosition(en) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.nextElementSibling?.getAttribute("data-part")).not.toBe("translation");
  });

  test("US-024-AC6: in pick-verses mode, ticking verse 1 sends the basmalah line with it", async () => {
    const shell = await renderQuranShell({ edit: (c) => (c.quran.lastSurah = 67) });
    await openQuranFromRail();
    clickButton("Pick verses");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select 67:1" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select 67:2" }));
    clickButton("Send to screen");
    const stored = realQuran().bySurah[66][0].arabic;
    // The audience renderer (drawn by the host preview from the published state) shows the line.
    await waitFor(() => expect(document.querySelector('[data-preview] [data-quran-page] [data-part="basmalah"]')).not.toBeNull());
    const line = document.querySelector('[data-preview] [data-quran-page] [data-part="basmalah"]')!;
    expect(line.textContent).toBe(firstFourWords(stored).head);
    expect(line.closest("[data-verse]")?.getAttribute("data-verse")).toBe("67:1");
    void shell;
  });
});
