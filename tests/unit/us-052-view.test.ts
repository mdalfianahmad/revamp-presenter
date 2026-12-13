// US-052: a view from the stream names its images as /asset/<id>. The audience window's validator
// (src/presenting/validate.ts, not this session's file) only accepts data URLs there, so the tablet
// page checks the view with the same validator on a stand-in and keeps the real paths.
import { describe, expect, test } from "vitest";
import { parseTabletView } from "../../src/remote/view";
import { parseAudienceView } from "../../src/presenting/validate";
import { A, pdf, slides, view } from "./helpers/tablet-env";

const ARABIC = "  بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ‏";

describe("US-052 tablet view check", () => {
  test("US-052-AC1: the audience validator alone refuses an image and a cached slide named by /asset/ paths (why the tablet check exists)", () => {
    const image = view({ kind: "image", title: "I", payload: { png: A(7) } });
    expect(parseAudienceView(image, "revamp")).toBeNull();
    expect(parseAudienceView(slides(0), "revamp")).toBeNull();
  });

  test("US-052-AC1: an image, a slide with cached sources and a pdf, with /asset/ paths, are accepted and the paths are kept exactly", () => {
    const image = view({ kind: "image", title: "I", payload: { png: A(7) } });
    expect(parseTabletView(image, "revamp")).toEqual(image);
    expect(parseTabletView(slides(2), "revamp")).toEqual(slides(2));
    expect(parseTabletView(pdf(3), "revamp")).toEqual(pdf(3));
  });

  test("US-052-AC1: a view with a data:image/png still passes as it does on the audience window", () => {
    const image = view({ kind: "image", title: "I", payload: { png: "data:image/png;base64,AAAA" } });
    expect(parseTabletView(image, "revamp")).toEqual(image);
  });

  test("US-052-AC1: a path that is not an /asset/ path in an image payload is refused, as the audience refuses it", () => {
    for (const png of ["https://example.invalid/x.png", "/asset/", "/asset/NOTHEX", "/assetx/" + "0".repeat(64), "javascript:alert(1)", 5]) {
      expect(parseTabletView(view({ kind: "image", title: "I", payload: { png } }), "revamp"), String(png)).toBeNull();
    }
    const bad = slides(0);
    (bad.live as { payload: { sources: string[] } }).payload.sources[1] = "https://example.invalid/other.png";
    expect(parseTabletView(bad, "revamp")).toBeNull();
  });

  test("US-052-AC1: text and verses pass through untouched: Arabic and translation strings are the same strings (Text rule)", () => {
    const quran = view({
      kind: "quran", title: "Q",
      payload: { verses: [{ surah: 1, ayah: 1, arabic: ARABIC, translation: " In the name of God,  the Entirely Merciful\t" }], textMode: "ar+tr", scale: 100, page: 0, pageCount: 1 },
    });
    const parsed = parseTabletView(quran, "revamp") as unknown as { live: { payload: { verses: { arabic: string; translation: string }[] } } };
    expect(parsed.live.payload.verses[0].arabic).toBe(ARABIC);
    expect(parsed.live.payload.verses[0].translation).toBe(" In the name of God,  the Entirely Merciful\t");
    const text = view({ kind: "text", title: "T", payload: { html: `<p lang="ar" dir="rtl">${ARABIC}</p>`, zoom: 100, scroll: 0 } });
    expect(parseTabletView(text, "revamp")).toEqual(text);
  });

  test("US-052-AC7: idle with each idle screen, and black, are views; nothing else is: null, junk and an unknown kind give null", () => {
    for (const idleScreen of ["none", "revamp", "relite", "btb"]) {
      expect(parseTabletView({ audience: "idle", live: null, keyboard: "on", idleScreen }, "revamp")).toMatchObject({ audience: "idle", idleScreen });
    }
    const held = { kind: "text", title: "T", payload: { html: "<p>x</p>", zoom: 100, scroll: 0 } };
    expect(parseTabletView({ audience: "black", live: held, keyboard: "on" }, "relite")).toMatchObject({ audience: "black", idleScreen: "relite" });
    for (const bad of [null, undefined, 5, "x", [], {}, { audience: "live", live: { kind: "menu", title: "t", payload: {} }, keyboard: "on" }]) {
      expect(parseTabletView(bad, "revamp"), JSON.stringify(bad)).toBeNull();
    }
  });
});
