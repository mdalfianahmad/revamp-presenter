// @vitest-environment jsdom
// US-019 in the Quran view: a failed data check (AC5), columns never shown (AC6), names from the metadata (AC7).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { parseCsv } from "../../src/quran/csv";
import { DATA_FILES } from "../../src/quran/files";
import { bundledFiles, realQuran, repoText, ROOT } from "./helpers/quran-data";
import { clickButton, enterQuran, openQuranFromRail, renderQuranShell, verseItem } from "./helpers/quran-shell";
import { fireEvent, waitFor } from "@testing-library/react";

const MESSAGE = "Quran data failed its check. Reinstall the app. Code QURAN-DATA.";

async function failedView(bundled: Record<string, Uint8Array>) {
  const shell = await renderQuranShell({ bundled });
  fireEvent.click(document.querySelector('[data-rail="quran"]')!);
  await waitFor(() => expect(document.querySelector('[data-view="quran"]')?.getAttribute("data-quran-state")).toBe("error"));
  return shell;
}

function withoutFile(path: string) {
  const files = bundledFiles();
  delete files[path];
  return files;
}

describe("US-019 Quran view and the data", () => {
  test("US-019-AC5: a missing data file shows the QURAN-DATA message and offers no verses", async () => {
    for (const path of [DATA_FILES.text, DATA_FILES.translation, DATA_FILES.metadata]) {
      const shell = await failedView(withoutFile(path));
      expect(screen.getByRole("alert").textContent).toBe(MESSAGE);
      expect(document.querySelectorAll("[data-verse]")).toHaveLength(0);
      expect(document.querySelector("[data-verse-list]")).toBeNull();
      expect((screen.getByRole("button", { name: "Send to screen" }) as HTMLButtonElement).disabled).toBe(true);
      expect(shell.mem.logLines()).toEqual(["2026-12-03T10:00:00.000Z QURAN-DATA cause=QURAN-DATA bytes=" + shell.mem.logLines()[0].split("bytes=")[1]]);
      shell.unmount();
    }
  });

  test("US-019-AC5: a wrong verse count at start shows the QURAN-DATA message and offers no verses", async () => {
    const files = bundledFiles();
    const text = repoText(DATA_FILES.text);
    // Drop one row (18:10): surah 18 then has 109 verses, not its 110.
    const cut = text.indexOf("\r\n18,10,");
    const end = text.indexOf("\r\n", cut + 2);
    files[DATA_FILES.text] = new TextEncoder().encode(text.slice(0, cut) + text.slice(end));
    await failedView(files);
    expect(screen.getByRole("alert").textContent).toBe(MESSAGE);
    expect(document.querySelectorAll("[data-verse]")).toHaveLength(0);
    // An extra verse line in the translation is refused too.
    const extra = bundledFiles();
    extra[DATA_FILES.translation] = new TextEncoder().encode(`${repoText(DATA_FILES.translation)}114|7|Not a verse.\n`);
    await failedView(extra);
    expect(screen.getAllByRole("alert").slice(-1)[0].textContent).toBe(MESSAGE);
  });

  test("US-019-AC6: the transliteration and the two English CSV columns are never displayed", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    const rows = parseCsv(repoText(DATA_FILES.text)).slice(1, 8);
    const shown = document.querySelector("[data-verse-list]")!.textContent!;
    for (const row of rows) {
      const [, , arabic, translit, plain, brackets] = row;
      expect(shown).toContain(arabic.split(" ").slice(-1)[0]);
      expect(shown).not.toContain(translit);
      // The CSV English columns lack en.sahih.txt's final punctuation, so a whole cell shown
      // would appear as the cell followed by something other than the en.sahih.txt ending.
      const fromFile = realQuran().bySurah[0][Number(row[1]) - 1].translation;
      for (const cell of [plain, brackets]) if (cell !== fromFile) expect(verseItem(`1:${row[1]}`)!.querySelector('[data-part="translation"]')!.textContent).not.toBe(cell);
    }
    expect(shown).not.toContain("All praise is due to Allah");
    expect(shown).toContain("[All] praise is [due] to Allah, Lord of the worlds -");
  });

  test("US-019-AC7: surah names shown come from tname and name in quran-data.xml, unchanged", async () => {
    await renderQuranShell();
    await openQuranFromRail();
    const q = realQuran();
    for (const n of [1, 6, 14, 18, 114]) {
      enterQuran(String(n));
      const title = document.querySelector("[data-quran-title]")!;
      expect(title.querySelector("[data-surah-tname]")!.textContent).toBe(q.surahs[n - 1].tname);
      expect(title.querySelector("[data-surah-name]")!.textContent).toBe(q.surahs[n - 1].name);
    }
  });

  test("US-019-AC7: a name changed in the metadata file is what the view shows; no name is a literal in app code", async () => {
    const files = bundledFiles();
    const xml = repoText(DATA_FILES.metadata).replace('tname="Al-Kahf"', 'tname="Al-Kahf (fixture)"').replace('name="الكهف"', 'name="الكهف ٢"');
    files[DATA_FILES.metadata] = new TextEncoder().encode(xml);
    await renderQuranShell({ bundled: files });
    await openQuranFromRail();
    clickButton("Al-Kahf (fixture) 18");
    expect(document.querySelector("[data-surah-tname]")!.textContent).toBe("Al-Kahf (fixture)");
    expect(document.querySelector("[data-surah-name]")!.textContent).toBe("الكهف ٢");
    // No tname or Arabic name of the metadata is written in src/.
    const names = realQuran().surahs.flatMap((s) => [s.tname, s.name]).filter((n) => n.length > 3);
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const p = join(dir, entry);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(entry)) {
          const text = readFileSync(p, "utf8");
          for (const n of names) if (text.includes(`"${n}"`) || text.includes(`'${n}'`) || text.includes(`>${n}<`)) found.push(`${relative(ROOT, p)}: ${n}`);
        }
      }
    };
    walk(join(ROOT, "src"));
    expect(found).toEqual([]);
  });
});
