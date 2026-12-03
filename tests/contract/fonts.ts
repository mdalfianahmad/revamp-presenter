import type { Page } from "@playwright/test";

/** The three bundled families (PRD 8.5) with a sample of the text each one sets. */
export const BUNDLED_FONTS = [
  { family: "Scheherazade New", sample: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", weights: ["400", "700"] },
  { family: "DM Sans", sample: "Revamp Presenter", weights: ["400", "500", "700"] },
  { family: "Cormorant Garamond", sample: "REVAMP", weights: ["500", "600"] },
] as const;

export interface FontReport {
  family: string;
  /**
   * Every face of this family that covers the sample text (by unicode-range, for each set
   * weight) reports status "loaded". Faces that do not cover the text are ignored: WebKit
   * reports some never-fetched faces as "loaded".
   */
  loaded: boolean;
  /** Faces of this family that cover the sample text. */
  faces: number;
}

/** Sets text in each bundled family on the page, waits for fonts, and reports per family. */
export async function setTextAndReportFonts(page: Page): Promise<FontReport[]> {
  return page.evaluate(async (fonts) => {
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    for (const f of fonts) {
      for (const w of f.weights) {
        const span = document.createElement("span");
        span.style.fontFamily = `"${f.family}"`;
        span.style.fontWeight = w;
        span.textContent = f.sample;
        box.appendChild(span);
      }
    }
    document.body.appendChild(box);
    await Promise.allSettled(
      fonts.flatMap((f) => f.weights.map((w) => document.fonts.load(`${w} 32px "${f.family}"`, f.sample))),
    );
    await document.fonts.ready;
    const faces = [...document.fonts];
    const norm = (s: string) => s.replace(/^["']|["']$/g, "");
    const ranges = (r: string) =>
      r.split(",").map((part) => {
        const [a, b] = part.trim().replace(/^U\+/i, "").split("-");
        return [parseInt(a, 16), parseInt(b ?? a, 16)] as const;
      });
    const covers = (ff: FontFace, text: string) =>
      [...text].filter((ch) => ch.trim() !== "").some((ch) => {
        const cp = ch.codePointAt(0)!;
        return ranges(ff.unicodeRange).some(([lo, hi]) => cp >= lo && cp <= hi);
      });
    return fonts.map((f) => {
      const relevant = faces.filter(
        (ff) => norm(ff.family) === f.family && (f.weights as readonly string[]).includes(ff.weight) && ff.style === "normal" && covers(ff, f.sample),
      );
      return { family: f.family, loaded: relevant.length > 0 && relevant.every((ff) => ff.status === "loaded"), faces: relevant.length };
    });
  }, BUNDLED_FONTS.map((f) => ({ family: f.family, sample: f.sample, weights: [...f.weights] })));
}
