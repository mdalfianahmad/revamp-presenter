// @vitest-environment jsdom
// US-025-AC3, AC4 and US-033-AC3 on the shipped host shell: the live Quran page moves by one,
// stops at the ends, and keeps its first verse on screen through a zoom. Heights come from the
// fake measurer (jsdom has no layout); the host runtime and the renderer share it.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { QURAN_SCALE } from "../../src/presenting/limits";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { setMeasurerFactory } from "../../src/quran/measure";
import { firstVerse, pageOf, paginate } from "../../src/quran/paginate";
import type { QuranPayload } from "../../src/presenting/types";
import { fakeFactory, fakeMeasurer, noYield } from "./helpers/fake-measurer";
import { clickButton, enterQuran, liveQuran, openQuranFromRail, renderQuranShell } from "./helpers/quran-shell";

const H = 1600;
const bar = PRESENTING_STRINGS.bar;

async function pagesOf(p: QuranPayload, scale = p.scale) {
  return paginate({ verses: p.verses, textMode: p.textMode, scale }, fakeMeasurer(H), noYield);
}

async function sendSurah(n: number) {
  const shell = await renderQuranShell();
  await openQuranFromRail();
  enterQuran(String(n));
  clickButton(PRESENTING_STRINGS.send);
  await waitFor(() => expect(liveQuran(shell.published)).not.toBeNull());
  return shell;
}

const press = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));
const currentPage = (published: unknown[]) => liveQuran(published)!.payload.page;
const settled = async (published: unknown[], page: number) => waitFor(() => expect(currentPage(published)).toBe(page));

beforeEach(() => setMeasurerFactory(() => fakeFactory(H)));
afterEach(() => setMeasurerFactory(null));

describe("US-025 live paging", () => {
  test("US-025-AC3: next and previous move one page; next on the last page and previous on the first do nothing", async () => {
    const { published } = await sendSurah(67);
    const pages = await pagesOf(liveQuran(published)!.payload);
    expect(pages.length).toBeGreaterThan(2);
    expect(currentPage(published)).toBe(0);
    press(bar.previous);
    await settled(published, 0);
    for (let i = 1; i < pages.length; i++) {
      press(bar.next);
      await settled(published, i);
    }
    // On the last page, next does nothing once the runtime has settled.
    press(bar.next);
    await settled(published, pages.length - 1);
    press(bar.next);
    press(bar.next);
    await settled(published, pages.length - 1);
    press(bar.previous);
    await settled(published, pages.length - 2);
  });

  test("US-025-AC4: zoom changes the scale in steps of 10 between 60 and 160, repaginates, and keeps the first verse of the current page on the new page", async () => {
    const { published } = await sendSurah(67);
    press(bar.next);
    press(bar.next);
    await settled(published, 2);
    /** One zoom step: the scale moves by one step within the limits, and the verse that led the page leads or is on the new page. */
    const step = async (label: string, delta: 1 | -1) => {
      const before = liveQuran(published)!.payload;
      const lead = firstVerse(await pagesOf(before), before.page)!;
      press(label);
      const scale = Math.min(QURAN_SCALE.max, Math.max(QURAN_SCALE.min, before.scale + delta * QURAN_SCALE.step));
      await waitFor(() => expect(liveQuran(published)!.payload.scale).toBe(scale));
      const after = await pagesOf(liveQuran(published)!.payload);
      await settled(published, pageOf(after, lead));
      return { scale, pages: after.length };
    };
    const seen: number[] = [];
    const counts = new Map<number, number>();
    for (let i = 0; i < 8; i++) {
      const r = await step(bar.zoomIn, 1);
      seen.push(r.scale);
      counts.set(r.scale, r.pages);
    }
    for (let i = 0; i < 12; i++) {
      const r = await step(bar.zoomOut, -1);
      seen.push(r.scale);
      counts.set(r.scale, r.pages);
    }
    expect(seen).toEqual([110, 120, 130, 140, 150, 160, 160, 160, 150, 140, 130, 120, 110, 100, 90, 80, 70, 60, 60, 60]);
    // Repaginated: a bigger scale needs more pages.
    expect(counts.get(160)!).toBeGreaterThan(counts.get(100)!);
    expect(counts.get(60)!).toBeLessThan(counts.get(100)!);
  });
});

describe("US-033-AC3 audience quran", () => {
  test("US-033-AC3: quran renders the current page per US-025", async () => {
    const { published } = await sendSurah(67);
    press(bar.next);
    await settled(published, 1);
    const pages = await pagesOf(liveQuran(published)!.payload);
    await waitFor(() => expect(document.querySelector("[data-preview] [data-quran-page][data-current]")?.getAttribute("data-quran-page")).toBe("1"));
    const current = document.querySelector("[data-preview] [data-quran-page][data-current]")!;
    const refs = Array.from(current.querySelectorAll("[data-quran-body] > [data-verse]")).map((e) => e.getAttribute("data-verse"));
    expect(refs).toEqual(pages[1].items.map((it) => `${it.ref.surah}:${it.ref.ayah}`));
    // The header names the surah and the range on that page.
    const header = current.querySelector("[data-quran-header]")!;
    expect(header.querySelector("[data-header-range]")!.textContent).toBe(`67:${pages[1].items[0].ref.ayah}–${pages[1].items[pages[1].items.length - 1].ref.ayah}`);
    // Only the current page is visible.
    const visible = Array.from(document.querySelectorAll<HTMLElement>("[data-preview] [data-quran-page]")).filter((p) => p.style.visibility !== "hidden");
    expect(visible).toHaveLength(1);
  });
});
