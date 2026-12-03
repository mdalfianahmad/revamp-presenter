// @vitest-environment jsdom
// US-023: Arabic only, or Arabic plus translation.
import { describe, expect, test } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { realQuran } from "./helpers/quran-data";
import { clickButton, liveQuran, openQuranFromRail, renderQuranShell, verseItem } from "./helpers/quran-shell";

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
const savedMode = (files: Record<string, string>) => JSON.parse(files["config.json"]).quran.textMode;

describe("US-023 text mode", () => {
  test("US-023-AC1: a two-option control switches Arabic only and Arabic + translation; the choice is saved as quran.textMode", async () => {
    const shell = await renderQuranShell();
    await openQuranFromRail();
    expect(pressed("Arabic + translation")).toBe("true");
    expect(pressed("Arabic only")).toBe("false");
    clickButton("Arabic only");
    expect(pressed("Arabic only")).toBe("true");
    expect(pressed("Arabic + translation")).toBe("false");
    await waitFor(() => expect(savedMode(shell.mem.files())).toBe("ar"));
    expect(document.querySelectorAll('[data-part="translation"]')).toHaveLength(0);
    clickButton("Arabic + translation");
    await waitFor(() => expect(savedMode(shell.mem.files())).toBe("ar+tr"));
    // A saved choice is what the view starts with.
    clickButton("Arabic only");
    await waitFor(() => expect(savedMode(shell.mem.files())).toBe("ar"));
    shell.unmount();
    await renderQuranShell({ files: shell.mem.files() });
    await openQuranFromRail();
    expect(pressed("Arabic only")).toBe("true");
  });

  test("US-023-AC2: with translation on, the fixed label Saheeh International shows and each verse shows its English under its Arabic", async () => {
    await renderQuranShell({ edit: (c) => (c.quran.lastSurah = 112) });
    await openQuranFromRail();
    expect(document.querySelector("[data-translation-label]")?.textContent).toBe("Saheeh International");
    for (const v of realQuran().bySurah[111]) {
      const item = verseItem(`112:${v.ayah}`)!;
      const ar = item.querySelector('[data-part="arabic"]')!;
      const en = item.querySelector('[data-part="translation"]')!;
      expect(en.textContent).toBe(v.translation);
      expect(ar.compareDocumentPosition(en) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    clickButton("Arabic only");
    expect(document.querySelector("[data-translation-label]")).toBeNull();
  });

  test("US-023-AC3: Arabic is marked right-to-left Arabic and English left-to-right", async () => {
    await renderQuranShell({ edit: (c) => (c.quran.lastSurah = 112) });
    await openQuranFromRail();
    const item = verseItem("112:2")!;
    const ar = item.querySelector('[data-part="arabic"]')!;
    const en = item.querySelector('[data-part="translation"]')!;
    expect([ar.getAttribute("dir"), ar.getAttribute("lang")]).toEqual(["rtl", "ar"]);
    expect([en.getAttribute("dir"), en.getAttribute("lang")]).toEqual(["ltr", "en"]);
  });

  test("US-023-AC4: the live content keeps the text mode it was sent with; switching the host control does not change it", async () => {
    const shell = await renderQuranShell({ edit: (c) => (c.quran.lastSurah = 112) });
    await openQuranFromRail();
    // Wait until "Send to screen" has finished mounting (its press handler is set in an effect).
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));
    clickButton("Send to screen");
    const sent = structuredClone(liveQuran(shell.published)!);
    expect(sent.payload.textMode).toBe("ar+tr");
    clickButton("Arabic only");
    await waitFor(() => expect(savedMode(shell.mem.files())).toBe("ar"));
    expect(liveQuran(shell.published)).toEqual(sent);
    clickButton("Send to screen");
    const second = liveQuran(shell.published)!;
    expect(second.payload.textMode).toBe("ar");
    expect(second.payload.verses.every((v) => v.translation === undefined)).toBe(true);
    clickButton("Arabic + translation");
    expect(liveQuran(shell.published)!.payload.textMode).toBe("ar");
  });

  test("US-023-AC5: every verse shows its reference surah:ayah beside it in the host view", async () => {
    await renderQuranShell({ edit: (c) => (c.quran.lastSurah = 18) });
    await openQuranFromRail();
    for (const v of realQuran().bySurah[17]) {
      expect(verseItem(`18:${v.ayah}`)!.querySelector("[data-ref]")!.textContent).toBe(`18:${v.ayah}`);
    }
    clickButton("Juz");
    const items = Array.from(document.querySelectorAll("[data-verse-list] [data-verse]"));
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(item.querySelector("[data-ref]")!.textContent).toBe(item.getAttribute("data-verse"));
  });
});
