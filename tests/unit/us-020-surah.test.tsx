// @vitest-environment jsdom
// US-020: whole surah mode in the Quran view, through the shipped shell on the in-memory bridge.
import { describe, expect, test } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { realQuran } from "./helpers/quran-data";
import { clickButton, enterQuran, inlineError, liveQuran, openQuranFromRail, renderQuranShell, shownRefs, typeQuran } from "./helpers/quran-shell";

const refs = (surah: number) => realQuran().bySurah[surah - 1].map((v) => `${v.surah}:${v.ayah}`);

describe("US-020 whole surah mode", () => {
  test("US-020-AC1: typing 18 and pressing Enter loads surah 18's verses in order", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    expect(shownRefs()).toEqual(refs(1));
    enterQuran("18");
    expect(shownRefs()).toEqual(refs(18));
    enterQuran("114");
    expect(shownRefs()).toEqual(refs(114));
    enterQuran("1");
    expect(shownRefs()).toEqual(refs(1));
  });

  test("US-020-AC2: typing part of a tname, in any case, lists the matches; choosing one loads it", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    typeQuran("KAH");
    const matches = Array.from(document.querySelectorAll("[data-surah-matches] button")).map((b) => b.textContent);
    expect(matches).toEqual(["Al-Kahf 18"]);
    typeQuran("al-a");
    const many = Array.from(document.querySelectorAll("[data-surah-matches] button")).map((b) => b.textContent);
    const q = realQuran();
    expect(many).toEqual(q.surahs.filter((s) => s.tname.toLowerCase().includes("al-a")).map((s) => `${s.tname} ${s.index}`));
    expect(many.length).toBeGreaterThan(1);
    expect(shownRefs()).toEqual(refs(1));
    fireEvent.click(screen.getByRole("button", { name: "Al-An'aam 6" }));
    expect(shownRefs()).toEqual(refs(6));
    expect(document.querySelector("[data-surah-matches]")).toBeNull();
  });

  test("US-020-AC3: a partial value does not load a surah while typing; Enter or choosing a match does", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    typeQuran("1");
    expect(shownRefs()).toEqual(refs(1));
    typeQuran("18");
    // Still surah 1 on the way: nothing loads before Enter.
    expect(shownRefs()).toEqual(refs(1));
    typeQuran("kahf");
    expect(shownRefs()).toEqual(refs(1));
    fireEvent.keyDown(document.querySelector("[data-quran-input]")!, { key: "Enter" });
    expect(shownRefs()).toEqual(refs(18));
  });

  test("US-020-AC4: a number outside 1 to 114 or a name with no match shows No such surah and the loaded surah is unchanged", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    enterQuran("36");
    const before = shownRefs();
    for (const bad of ["0", "115", "999", "-3", "zzz", "18x"]) {
      enterQuran(bad);
      expect(inlineError(), bad).toBe("No such surah");
      expect(shownRefs(), bad).toEqual(before);
    }
    typeQuran("zzz");
    expect(document.querySelector("[data-surah-matches] button")).toBeNull();
    enterQuran("67");
    expect(inlineError()).toBeNull();
    expect(shownRefs()).toEqual(refs(67));
  });

  test("US-020-AC5: the quick chips load surahs 36, 18 and 67", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    const q = realQuran();
    for (const n of [36, 18, 67]) {
      clickButton(`${q.surahs[n - 1].tname} ${n}`);
      expect(shownRefs()).toEqual(refs(n));
    }
    const chips = Array.from(document.querySelectorAll("[data-quran-chips] button")).map((b) => b.textContent);
    expect(chips).toEqual([36, 18, 67].map((n) => `${q.surahs[n - 1].tname} ${n}`));
  });

  test("US-020-AC6: Send to screen sends kind quran with all verses of the loaded surah", async () => {
    const shell = await renderQuranShell();
    await openQuranFromRail();
    enterQuran("18");
    clickButton("Send to screen");
    const live = liveQuran(shell.published)!;
    expect(live.kind).toBe("quran");
    const stored = realQuran().bySurah[17];
    expect(live.payload.verses).toEqual(stored.map((v) => ({ surah: v.surah, ayah: v.ayah, arabic: v.arabic, translation: v.translation })));
    expect(live.payload.textMode).toBe("ar+tr");
    expect(live.payload.page).toBe(0);
  });
});
