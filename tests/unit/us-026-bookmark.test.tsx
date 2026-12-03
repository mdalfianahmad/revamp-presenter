// @vitest-environment jsdom
// US-026: the bookmark is the first verse of the live Quran page (or the first verse visible in
// the host view), shown as text, resumable in juz mode, replaced after one confirmation, and kept
// across a restart. Page heights come from the fake measurer (jsdom has no layout).
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { setMeasurerFactory } from "../../src/quran/measure";
import { firstVerse, pageOf, paginate } from "../../src/quran/paginate";
import { QURAN_STRINGS } from "../../src/quran/strings";
import { fakeFactory, fakeMeasurer, noYield } from "./helpers/fake-measurer";
import { clickButton, enterQuran, liveQuran, openQuranFromRail, openReadJuz, quranReady, renderQuranShell, shownRefs, verseItem } from "./helpers/quran-shell";

const H = 1600;
const B = QURAN_STRINGS.bookmark;
const bar = PRESENTING_STRINGS.bar;
const press = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));
const bookmarkText = () => document.querySelector("[data-bookmark]")?.textContent ?? null;

beforeEach(() => setMeasurerFactory(() => fakeFactory(H)));
afterEach(() => setMeasurerFactory(null));

/** Lay the host list out so that `ref` is the first verse whose box reaches below the list top. */
function scrollListTo(ref: string) {
  const list = document.querySelector<HTMLElement>("[data-verse-list]")!;
  list.getBoundingClientRect = () => ({ top: 100, bottom: 700, left: 0, right: 800, width: 800, height: 600, x: 0, y: 100, toJSON() {} }) as DOMRect;
  const items = Array.from(list.querySelectorAll<HTMLElement>(":scope > [data-verse]"));
  const at = items.findIndex((e) => e.getAttribute("data-verse") === ref);
  items.forEach((e, i) => {
    const top = 100 + (i - at) * 80;
    e.getBoundingClientRect = () => ({ top, bottom: top + 80, left: 0, right: 800, width: 800, height: 80, x: 0, y: top, toJSON() {} }) as DOMRect;
  });
}

describe("US-026 bookmark", () => {
  test("US-026-AC1: Set bookmark saves the first verse of the current live Quran page as quran.bookmark", async () => {
    const shell = await renderQuranShell();
    await openQuranFromRail();
    enterQuran("67");
    clickButton(PRESENTING_STRINGS.send);
    await waitFor(() => expect(liveQuran(shell.published)).not.toBeNull());
    press(bar.next);
    press(bar.next);
    await waitFor(() => expect(liveQuran(shell.published)!.payload.page).toBe(2));
    const payload = liveQuran(shell.published)!.payload;
    const pages = await paginate({ verses: payload.verses, textMode: payload.textMode, scale: payload.scale }, fakeMeasurer(H), noYield);
    const expected = firstVerse(pages, 2)!;
    expect(expected.ayah).toBeGreaterThan(1);
    // The host list is scrolled elsewhere: the live page wins.
    scrollListTo("67:3");
    await waitFor(() => expect(bookmarkText()).not.toBeNull());
    clickButton(B.set);
    await waitFor(() => expect(shell.store().getState().config.quran.bookmark).toEqual(expected));
  });

  test("US-026-AC1: with nothing Quran live, Set bookmark saves the first verse visible in the host view", async () => {
    const shell = await renderQuranShell();
    await openQuranFromRail();
    enterQuran("18");
    scrollListTo("18:10");
    clickButton(B.set);
    await waitFor(() => expect(shell.store().getState().config.quran.bookmark).toEqual({ surah: 18, ayah: 10 }));
  });

  test("US-026-AC2: the bookmark shows as text; with none it reads No bookmark and Resume is disabled", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    expect(bookmarkText()).toBe(B.none);
    expect((screen.getByRole("button", { name: B.resume }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    await renderQuranShell({ edit: (c) => (c.quran.bookmark = { surah: 2, ayah: 142 }) });
    await openQuranFromRail();
    expect(bookmarkText()).toBe("Bookmark 2:142");
    expect((screen.getByRole("button", { name: B.resume }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("US-026-AC3: Resume opens juz mode at the juz holding the bookmark, scrolled to it; sending starts the audience on the page holding it", async () => {
    const scrolled: string[] = [];
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.getAttribute("data-verse") ?? "");
    };
    try {
      const shell = await renderQuranShell({ edit: (c) => (c.quran.bookmark = { surah: 2, ayah: 200 }) });
      await openQuranFromRail();
      clickButton(B.resume);
      await quranReady();
      // Juz 2 runs from 2:142 to 2:252.
      expect(screen.getByRole("button", { name: QURAN_STRINGS.modes.juz }).getAttribute("aria-pressed")).toBe("true");
      expect(shownRefs()[0]).toBe("2:142");
      expect(shownRefs()).toContain("2:200");
      await waitFor(() => expect(scrolled).toContain("2:200"));
      expect(verseItem("2:200")).not.toBeNull();
      clickButton(PRESENTING_STRINGS.send);
      await waitFor(() => expect(liveQuran(shell.published)).not.toBeNull());
      const payload = liveQuran(shell.published)!.payload;
      const pages = await paginate({ verses: payload.verses, textMode: payload.textMode, scale: payload.scale }, fakeMeasurer(H), noYield);
      const at = pageOf(pages, { surah: 2, ayah: 200 });
      expect(at).toBeGreaterThan(0);
      await waitFor(() => expect(liveQuran(shell.published)!.payload.page).toBe(at));
      // The audience (drawn by the host preview) shows that page.
      await waitFor(() =>
        expect(Array.from(document.querySelectorAll("[data-preview] [data-quran-page][data-current] [data-verse]"), (e) => e.getAttribute("data-verse"))).toContain("2:200"),
      );
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  test("US-026-AC4: setting a new bookmark replaces the old one only after one confirmation", async () => {
    const shell = await renderQuranShell({ edit: (c) => (c.quran.bookmark = { surah: 2, ayah: 142 }) });
    await openQuranFromRail();
    enterQuran("36");
    scrollListTo("36:5");
    clickButton(B.set);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Replace bookmark 2:142 with 36:5?");
    expect(shell.store().getState().config.quran.bookmark).toEqual({ surah: 2, ayah: 142 });
    // Cancel keeps the old one.
    fireEvent.click(screen.getByRole("button", { name: B.cancel }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(shell.store().getState().config.quran.bookmark).toEqual({ surah: 2, ayah: 142 });
    // Confirm replaces it.
    clickButton(B.set);
    fireEvent.click(screen.getByRole("button", { name: B.replace }));
    await waitFor(() => expect(shell.store().getState().config.quran.bookmark).toEqual({ surah: 36, ayah: 5 }));
    expect(bookmarkText()).toBe("Bookmark 36:5");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("US-026-AC5: the bookmark and quran.lastJuz are present after an app restart", async () => {
    const shell = await renderQuranShell();
    await openReadJuz();
    enterQuran("5");
    clickButton(PRESENTING_STRINGS.send);
    await waitFor(() => expect(shell.store().getState().config.quran.lastJuz).toBe(5));
    scrollListTo("4:30");
    clickButton(B.set);
    await waitFor(() => expect(shell.store().getState().config.quran.bookmark).not.toBeNull());
    const saved = shell.store().getState().config.quran.bookmark;
    // Restart: a new shell on the same config folder.
    const files = shell.mem.files();
    cleanup();
    const again = await renderQuranShell({ files });
    expect(again.store().getState().config.quran.bookmark).toEqual(saved);
    expect(again.store().getState().config.quran.lastJuz).toBe(5);
    await openReadJuz();
    expect(shownRefs()[0]).toBe("4:24");
    expect(bookmarkText()).toBe(`Bookmark ${saved!.surah}:${saved!.ayah}`);
  });
});
