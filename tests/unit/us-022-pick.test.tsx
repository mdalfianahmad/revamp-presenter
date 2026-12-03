// @vitest-environment jsdom
// US-022: pick verses mode.
import { describe, expect, test } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { realQuran } from "./helpers/quran-data";
import { clickButton, enterQuran, inlineError, liveQuran, openQuranFromRail, renderQuranShell, shownRefs } from "./helpers/quran-shell";

const box = (ref: string) => screen.getByRole("checkbox", { name: `Select ${ref}` }) as HTMLInputElement;
const ticked = () => Array.from(document.querySelectorAll<HTMLInputElement>("[data-verse-list] input[type=checkbox]")).filter((c) => c.checked).map((c) => c.closest("[data-verse]")!.getAttribute("data-verse"));
const footer = () => document.querySelector("[data-selection-label]")?.textContent;
const sendButton = () => screen.getByRole("button", { name: "Send to screen" }) as HTMLButtonElement;

async function pickMode(surah = 18) {
  const shell = await renderQuranShell({ edit: (c) => (c.quran.lastSurah = surah) });
  await openQuranFromRail();
  clickButton("Pick verses");
  return shell;
}

describe("US-022 pick verses", () => {
  test("US-022-AC1: each verse of the loaded surah has a checkbox; the footer shows n verses selected", async () => {
    await pickMode(18);
    const items = document.querySelectorAll("[data-verse-list] [data-verse]");
    expect(items).toHaveLength(110);
    items.forEach((item) => expect(item.querySelector("input[type=checkbox]"), item.getAttribute("data-verse")!).not.toBeNull());
    expect(footer()).toBe("0 verses selected");
    fireEvent.click(box("18:1"));
    expect(footer()).toBe("1 verse selected");
    fireEvent.click(box("18:2"));
    fireEvent.click(box("18:3"));
    expect(footer()).toBe("3 verses selected");
    fireEvent.click(box("18:2"));
    expect(footer()).toBe("2 verses selected");
  });

  test("US-022-AC2: 18:10-12 and Enter loads surah 18 and ticks 10, 11 and 12; 18:10 ticks one verse", async () => {
    await pickMode(36);
    expect(shownRefs()[0]).toBe("36:1");
    enterQuran("18:10-12");
    expect(shownRefs()).toEqual(realQuran().bySurah[17].map((v) => `18:${v.ayah}`));
    expect(ticked()).toEqual(["18:10", "18:11", "18:12"]);
    expect(footer()).toBe("3 verses selected");
    enterQuran("18:10");
    expect(ticked()).toEqual(["18:10"]);
    expect(footer()).toBe("1 verse selected");
  });

  test("US-022-AC3: malformed or out-of-range input shows the inline message and changes no ticks", async () => {
    await pickMode(18);
    enterQuran("18:5-6");
    const before = ticked();
    const cases: [string, string][] = [
      ["18:", "Use the form 18:10-12"],
      ["18:12-10", "Use the form 18:10-12"],
      ["18:999", "Surah 18 has 110 verses"],
      ["18:100-111", "Surah 18 has 110 verses"],
      ["115:1", "Use the form 18:10-12"],
      ["0:1", "Use the form 18:10-12"],
      ["18:0", "Use the form 18:10-12"],
      ["abc", "Use the form 18:10-12"],
      ["18-10", "Use the form 18:10-12"],
      ["", "Use the form 18:10-12"],
    ];
    for (const [input, message] of cases) {
      enterQuran(input);
      expect(inlineError(), input).toBe(message);
      expect(ticked(), input).toEqual(before);
      expect(shownRefs()[0]).toBe("18:1");
    }
    enterQuran("67:1-2");
    expect(inlineError()).toBeNull();
    expect(ticked()).toEqual(["67:1", "67:2"]);
  });

  test("US-022-AC4: Send to screen sends the ticked verses in ascending order whatever order they were ticked in", async () => {
    const shell = await pickMode(18);
    for (const a of [12, 3, 10, 1]) fireEvent.click(box(`18:${a}`));
    clickButton("Send to screen");
    expect(liveQuran(shell.published)!.payload.verses.map((v) => v.ayah)).toEqual([1, 3, 10, 12]);
    const stored = realQuran().bySurah[17];
    expect(liveQuran(shell.published)!.payload.verses[2]).toEqual({ surah: 18, ayah: 10, arabic: stored[9].arabic, translation: stored[9].translation });
  });

  test("US-022-AC5: with no verse ticked, Send to screen is disabled", async () => {
    const shell = await pickMode(18);
    expect(sendButton().disabled).toBe(true);
    fireEvent.click(sendButton());
    expect(shell.mem.mutations.includes("publishPresenting") ? liveQuran(shell.published) : null).toBeNull();
    fireEvent.click(box("18:5"));
    expect(sendButton().disabled).toBe(false);
    fireEvent.click(box("18:5"));
    expect(sendButton().disabled).toBe(true);
    // The rail Present button has nothing to press either.
    expect((document.querySelector('[data-rail="present"]') as HTMLButtonElement).disabled).toBe(true);
  });

  test("US-022-AC6: changing ticks after sending does not change the live content", async () => {
    const shell = await pickMode(18);
    fireEvent.click(box("18:10"));
    fireEvent.click(box("18:11"));
    clickButton("Send to screen");
    const sent = structuredClone(liveQuran(shell.published));
    const count = shell.published.length;
    fireEvent.click(box("18:12"));
    fireEvent.click(box("18:10"));
    enterQuran("67:1-3");
    await new Promise((r) => setTimeout(r, 20));
    expect(liveQuran(shell.published)).toEqual(sent);
    expect(shell.published.length).toBe(count);
  });
});
