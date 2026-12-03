// @vitest-environment jsdom
// US-011: extraction from the saved fixtures (spike (a)), never the live site.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { chooseView } from "../../src/pages/decide";
import { extractPage, isEmptyPage, type ExtractedPage } from "../../src/pages/extract";
import { CONTENT_IMAGE_HOST, isFetchableUrl, jsonUrl, withoutQuery } from "../../src/pages/url";

const read = (p: string) => readFileSync(p, "utf8");
const JSON_FIXTURE = read("tests/fixtures/revamp/doa-before-studying.format-json.json");
const HTML_FIXTURE = read("tests/fixtures/revamp/doa-before-studying.html");
const TEXT_ONLY = read("tests/fixtures/pages/text-only.format-json.json");

/** One Arabic line as stored in the fixture (read from the file, so its code points are exact). */
const ARABIC_LINE = (JSON.parse(JSON_FIXTURE) as { mainContent: string }).mainContent.split(">").find((part) => part.startsWith("\u0633\u064f\u0628\u0652"))!.split("<")[0];

const JSON_TYPE = "application/json;charset=utf-8";
const HTML_TYPE = "text/html;charset=utf-8";

const fromJson = () => extractPage(JSON_FIXTURE, JSON_TYPE)!;
const fromHtml = () => extractPage(HTML_FIXTURE, HTML_TYPE)!;
const slideNames = (p: ExtractedPage) => p.images.map((u) => u.split("/").pop());
const NINE = ["Slide1.PNG", "Slide2.PNG", "Slide3.PNG", "Slide4.PNG", "Slide5.PNG", "Slide6.PNG", "Slide7.PNG", "Slide8.PNG", "Slide9.PNG"];

/** A page from a hand-made `mainContent`. */
const page = (mainContent: string, title = "T") => extractPage(JSON.stringify({ mainContent, collection: { title } }), JSON_TYPE)!;

describe("US-011-AC2: slide images from the saved fixture", () => {
  test("US-011-AC2: the ?format=json fixture gives exactly 9 slide images, Slide1 to Slide9 in order", () => {
    const p = fromJson();
    expect(p.images).toHaveLength(9);
    expect(slideNames(p)).toEqual(NINE);
    expect(p.images.every((u) => new URL(u).hostname === CONTENT_IMAGE_HOST)).toBe(true);
  });

  test("US-011-AC2: the HTML fixture (the fallback) gives the same 9 images in the same order", () => {
    expect(fromHtml().images).toEqual(fromJson().images);
  });

  test("US-011-AC2: each slide appears more than once in the source, and once in the result", () => {
    const p = fromJson();
    for (const u of p.images) expect(JSON_FIXTURE.split(u).length - 1).toBeGreaterThanOrEqual(2);
    expect(new Set(p.images).size).toBe(p.images.length);
  });

  test("US-011-AC2: duplicates are removed by image URL without its query string, keeping first-seen order", () => {
    const a = `https://${CONTENT_IMAGE_HOST}/content/v1/x/Slide1.PNG`;
    const b = `https://${CONTENT_IMAGE_HOST}/content/v1/x/Slide2.PNG`;
    const p = page(`<img src="${a}?format=1500w"><img data-src="${b}"><img src="${a}?format=300w"><img data-image="${b}?v=2"><img src="${a}">`);
    expect(p.images).toEqual([`${a}?format=1500w`, b]);
    expect(withoutQuery(`${a}?format=1500w#frag`)).toBe(a);
  });
});

describe("US-011-AC3: title and main content only", () => {
  test("US-011-AC3: the title comes from the page, exactly as stored", () => {
    expect(fromJson().title).toBe("Doa before studying");
    expect(fromHtml().title).toBe("Doa before studying");
  });

  test("US-011-AC3: the main content keeps the page text (English and Arabic) exactly as stored", () => {
    for (const p of [fromJson(), fromHtml()]) {
      const doc = new DOMParser().parseFromString(p.html, "text/html");
      const text = doc.body.textContent ?? "";
      expect(text).toContain("By al-Imām Abd-Allāh b. Alawi b. Muhammad al-Haddad");
      expect(text).toContain(ARABIC_LINE);
      expect(text).toContain("I hereby intend to learn and to teach.");
    }
  });

  test("US-011-AC3: no header, navigation, footer, cookie banner or script in what is returned (HTML fixture)", () => {
    // The fixture does carry all of these around the content.
    for (const tag of ["<header", "<nav", "<footer", "<script", "cookie"]) expect(HTML_FIXTURE.toLowerCase()).toContain(tag);
    const p = fromHtml();
    const doc = new DOMParser().parseFromString(p.html, "text/html");
    expect(doc.querySelectorAll("header, nav, footer, script, style, noscript, iframe, form").length).toBe(0);
    expect(p.html.toLowerCase()).not.toContain("cookie");
    expect(p.html).not.toContain("Revamp.sg"); // the site name in <title> and the header
    expect(doc.body.textContent).not.toContain("Privacy Policy");
  });

  test("US-011-AC3: no script, style or noscript in what is returned (JSON fixture)", () => {
    expect(JSON_FIXTURE).toContain("<noscript");
    const doc = new DOMParser().parseFromString(fromJson().html, "text/html");
    expect(doc.querySelectorAll("script, style, noscript, header, nav, footer, iframe, form").length).toBe(0);
  });
});

describe("US-011-AC4: which view a page opens in", () => {
  test("US-011-AC4: with render auto, a page with content images on the CDN opens as slides", () => {
    expect(chooseView("auto", fromJson())).toBe("slides");
    expect(chooseView(undefined, fromJson())).toBe("slides");
    expect(chooseView("auto", page(`<p>x</p><img src="https://${CONTENT_IMAGE_HOST}/a/One.png">`))).toBe("slides");
  });

  test("US-011-AC4: with render auto, a page with none opens as text (an image elsewhere does not count)", () => {
    const t = extractPage(TEXT_ONLY, JSON_TYPE)!;
    expect(t.images).toEqual([]);
    expect(chooseView("auto", t)).toBe("text");
    expect(chooseView("auto", page(`<p>x</p><img src="https://cdn.example.test/${CONTENT_IMAGE_HOST}/a.png">`))).toBe("text");
  });

  test("US-011-AC4: render slides or text forces the view", () => {
    expect(chooseView("text", fromJson())).toBe("text");
    expect(chooseView("slides", page(`<p>x</p><img src="https://${CONTENT_IMAGE_HOST}/a/One.png">`))).toBe("slides");
  });
});

describe("US-011-AC5: slides win when a page has both", () => {
  test("US-011-AC5: the fixture has text and slide images, and opens as slides under auto", () => {
    const p = fromJson();
    expect(p.images.length).toBeGreaterThan(0);
    expect(new DOMParser().parseFromString(p.html, "text/html").body.textContent!.length).toBeGreaterThan(500);
    expect(chooseView("auto", p)).toBe("slides");
  });
});

describe("US-011-AC6: only http and https", () => {
  test("US-011-AC6: http and https are fetchable; every other scheme is not", () => {
    expect(isFetchableUrl("https://www.example.test/a")).toBe(true);
    expect(isFetchableUrl("http://www.example.test/a")).toBe(true);
    expect(isFetchableUrl("HTTPS://www.example.test/a")).toBe(true);
    for (const bad of ["file:///etc/passwd", "ftp://example.test/x", "javascript:alert(1)", "data:text/html,x", "about:blank", "example.test/a", "", "httpx://a"]) {
      expect(isFetchableUrl(bad), bad).toBe(false);
    }
  });
});

describe("US-015-AC4: an empty page", () => {
  test("US-015-AC4: no title, no text and no images is empty; any one of them is not", () => {
    expect(isEmptyPage(page("<div><p> </p><br></div>", ""))).toBe(true);
    expect(isEmptyPage(page("<div></div>", "A title"))).toBe(false);
    expect(isEmptyPage(page("<p>Some text</p>", ""))).toBe(false);
    expect(isEmptyPage(page(`<img src="https://${CONTENT_IMAGE_HOST}/a/One.png">`, ""))).toBe(false);
    expect(isEmptyPage(fromJson())).toBe(false);
  });

  test("US-015-AC4: a body that is neither the JSON form nor HTML with content extracts as empty", () => {
    const p = extractPage("", "text/html")!;
    expect(isEmptyPage(p)).toBe(true);
  });
});

test("the JSON form of a page URL adds format=json to its query", () => {
  expect(jsonUrl("https://www.example.test/doa")).toBe("https://www.example.test/doa?format=json");
  expect(jsonUrl("https://www.example.test/doa?x=1")).toBe("https://www.example.test/doa?x=1&format=json");
  expect(jsonUrl("https://www.example.test/doa#top")).toBe("https://www.example.test/doa?format=json#top");
});
