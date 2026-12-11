// @vitest-environment jsdom
// Session 24. No PRD criterion: Alfian's request, 11 December 2026: "for mawlid ad diya ul lami,
// after clicking, i want to be able to choose the sections to go to. for example, opening dua,
// muqaddimah, quran recitation, fasal 1, 2, 3, 4, mahalul qiyam, closing dua."
// Sections are config (`slides.sections`, by page address), so any slides page can have them.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { DOA_JSON, jsonPage, openItem, pageNode, renderPagesShell } from "./helpers/pages-shell";
import { seedConfig } from "../../src/config/seed";
import { normalize } from "../../src/config/migrate";
import { currentSection, sectionsFor } from "../../src/slides/sections";
import { SLIDE_STRINGS } from "../../src/slides/strings";

const MAWLID = "https://www.revamp.sg/ad-diya-ul-lami";
const URL_A = "https://www.example.test/doa";
const PARTS = [
  { label: "Part one", slide: 1 },
  { label: "Part two", slide: 4 },
  { label: "Part three", slide: 8 },
];

class FakeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => {
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
});
afterEach(() => {
  cleanup();
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

describe("slide sections (pure)", () => {
  test("the seed gives the Mawlid its nine sections, at the slides that carry their titles (130 slides, checked 11 December 2026)", () => {
    const sections = sectionsFor(seedConfig().slides.sections, MAWLID, 130);
    expect(sections.map((s) => [s.label, s.index + 1])).toEqual([
      ["Opening Doa", 2],
      ["Muqaddimah", 6],
      ["Quranic Verses", 20],
      ["Fasal 1", 23],
      ["Fasal 2", 39],
      ["Fasal 3", 53],
      ["Fasal 4", 67],
      ["Mahallul Qiyam", 84],
      ["Closing Doa", 107],
    ]);
  });

  test("a page with no entry has no sections", () => {
    expect(sectionsFor(seedConfig().slides.sections, URL_A, 9)).toEqual([]);
    expect(sectionsFor({}, MAWLID, 130)).toEqual([]);
    expect(sectionsFor(undefined, MAWLID, 130)).toEqual([]);
  });

  test("entries are ordered by slide; one that cannot be used is dropped and the others stay", () => {
    const raw = {
      [URL_A]: [
        { label: "Late", slide: 8 },
        { label: "Early", slide: 2 },
        { label: "Past the end", slide: 10 },
        { label: "Zero", slide: 0 },
        { label: "Half", slide: 2.5 },
        { label: "   ", slide: 3 },
        { label: 7, slide: 3 },
        { slide: 4 },
        "text",
        null,
        { label: "Same slide again", slide: 2 },
      ],
    };
    expect(sectionsFor(raw, URL_A, 9)).toEqual([
      { label: "Early", index: 1 },
      { label: "Late", index: 7 },
    ]);
  });

  test("a list that is not a list, or a page with no slides, gives no sections", () => {
    expect(sectionsFor({ [URL_A]: "Part one" }, URL_A, 9)).toEqual([]);
    expect(sectionsFor({ [URL_A]: PARTS }, URL_A, 0)).toEqual([]);
  });

  test("a label is shown exactly as stored", () => {
    const label = " Du'ā`  of Closing ";
    expect(sectionsFor({ [URL_A]: [{ label, slide: 1 }] }, URL_A, 9)[0].label).toBe(label);
  });

  test("the current section is the last one that starts at or before the slide; none before the first", () => {
    const sections = sectionsFor({ [URL_A]: [{ label: "A", slide: 2 }, { label: "B", slide: 5 }] }, URL_A, 9);
    expect([0, 1, 2, 3, 4, 8].map((i) => currentSection(sections, i))).toEqual([-1, 0, 0, 0, 1, 1]);
    expect(currentSection([], 3)).toBe(-1);
  });

  test("a settings file written before sections existed gains the seeded ones and keeps its own", () => {
    const old = structuredClone(seedConfig()) as unknown as Record<string, unknown>;
    delete old.slides;
    expect(sectionsFor(normalize(old).slides.sections, MAWLID, 130)).toHaveLength(9);
    const own = structuredClone(seedConfig()) as unknown as { slides: { sections: Record<string, unknown> } };
    own.slides.sections[URL_A] = PARTS;
    own.slides.sections[MAWLID] = [{ label: "Only this", slide: 3 }];
    const kept = normalize(own as unknown as Record<string, unknown>).slides.sections;
    expect(kept[URL_A]).toEqual(PARTS);
    expect(kept[MAWLID]).toEqual([{ label: "Only this", slide: 3 }]);
  });
});

const counter = () => document.querySelector("[data-slide-counter]")?.textContent;
const bar = () => document.querySelector("[data-slide-sections]");
const chips = () => Array.from(document.querySelectorAll<HTMLButtonElement>("[data-slide-sections] [data-slide-section]"));
const current = () => chips().filter((c) => c.getAttribute("aria-current") === "true").map((c) => c.textContent);

async function open(sections?: unknown) {
  const shell = await renderPagesShell({
    items: [pageNode("a", URL_A)],
    pages: jsonPage(URL_A, DOA_JSON),
    edit: (c) => {
      if (sections !== undefined) (c.slides.sections as Record<string, unknown>)[URL_A] = sections;
    },
  });
  openItem("Page a");
  await waitFor(() => expect(counter()).toBe("1 / 9"));
  return shell;
}

describe("slide sections in the slides view", () => {
  test("a page with sections shows them in order, named as a group; choosing one goes to its first slide", async () => {
    await open(PARTS);
    expect(bar()?.getAttribute("aria-label")).toBe(SLIDE_STRINGS.sections);
    expect(chips().map((c) => c.textContent)).toEqual(["Part one", "Part two", "Part three"]);
    expect(current()).toEqual(["Part one"]);
    act(() => fireEvent.click(chips()[1]));
    expect(counter()).toBe("4 / 9");
    expect(current()).toEqual(["Part two"]);
    act(() => fireEvent.click(chips()[2]));
    expect(counter()).toBe("8 / 9");
    act(() => fireEvent.click(chips()[0]));
    expect(counter()).toBe("1 / 9");
  });

  test("the marked section follows Next, Previous and the thumbnails", async () => {
    await open(PARTS);
    const next = document.querySelector<HTMLButtonElement>('button[aria-label="Next slide"]')!;
    act(() => fireEvent.click(next));
    act(() => fireEvent.click(next));
    expect(current()).toEqual(["Part one"]);
    act(() => fireEvent.click(next));
    expect(counter()).toBe("4 / 9");
    expect(current()).toEqual(["Part two"]);
    act(() => fireEvent.click(document.querySelectorAll<HTMLButtonElement>("[data-thumb]")[8]));
    expect(current()).toEqual(["Part three"]);
  });

  test("before the first section starts, none is marked", async () => {
    await open([{ label: "Later", slide: 3 }]);
    expect(current()).toEqual([]);
  });

  test("a page with no sections shows no section bar", async () => {
    await open();
    expect(bar()).toBeNull();
    await waitFor(() => expect(document.querySelectorAll("[data-thumb]")).toHaveLength(9));
  });

  test("Send to screen after choosing a section sends that section's first slide", async () => {
    const { published } = await open(PARTS);
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));
    act(() => fireEvent.click(chips()[1]));
    act(() => fireEvent.click(document.querySelector<HTMLButtonElement>("[data-send-to-screen] button")!));
    await waitFor(() => {
      const last = published[published.length - 1] as { live: { kind: string; payload: { index: number } } | null };
      expect(last.live?.kind).toBe("slides");
      expect(last.live?.payload.index).toBe(3);
    });
  });
});
