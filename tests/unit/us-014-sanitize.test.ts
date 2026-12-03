// @vitest-environment jsdom
// US-014: the one sanitiser (src/pages/sanitize.ts). The same output is what the host text view
// renders and what a text payload carries to the audience.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { extractPage } from "../../src/pages/extract";
import { ALLOWED_ELEMENTS, sanitizePageHtml } from "../../src/pages/sanitize";
import { CONTENT_IMAGE_HOST } from "../../src/pages/url";

const read = (p: string) => readFileSync(p, "utf8");
const HOSTILE = (JSON.parse(read("tests/fixtures/pages/hostile.format-json.json")) as { mainContent: string }).mainContent;
const DOA = extractPage(read("tests/fixtures/revamp/doa-before-studying.format-json.json"), "application/json")!;

const dom = (html: string) => {
  const box = document.createElement("div");
  // Test inspection only: jsdom runs no script here.
  box.innerHTML = html;
  return box;
};
const tags = (el: Element) => Array.from(el.querySelectorAll("*"), (e) => e.localName);
const attrs = (el: Element) => Array.from(el.querySelectorAll("*")).flatMap((e) => e.getAttributeNames().map((a) => `${e.localName}[${a}]`));

const IMG = `https://${CONTENT_IMAGE_HOST}/content/v1/x/Slide1.PNG`;

describe("US-014-AC1: only the allowed elements and attributes", () => {
  test("US-014-AC1: the allowed list is headings, paragraphs, line breaks, lists, blockquotes, emphasis, spans and images", () => {
    expect([...ALLOWED_ELEMENTS].sort()).toEqual(["b", "blockquote", "br", "em", "h1", "h2", "h3", "h4", "h5", "h6", "i", "img", "li", "ol", "p", "span", "strong", "ul"]);
  });

  test("US-014-AC1: allowed elements are kept with their text", () => {
    const html = "<h1>H1</h1><h2>H2</h2><h6>H6</h6><p>P<br>line</p><ul><li>U</li></ul><ol><li>O</li></ol><blockquote>Q</blockquote><p><em>e</em><strong>s</strong><i>i</i><b>b</b></p>";
    const out = dom(sanitizePageHtml(html, []));
    expect(tags(out)).toEqual(["h1", "h2", "h6", "p", "br", "ul", "li", "ol", "li", "blockquote", "p", "em", "strong", "i", "b"]);
    expect(out.textContent).toBe("H1H2H6PlineUOQesib");
  });

  test("US-014-AC1: every other element is removed (its text stays unless it is code or embedded content)", () => {
    const html = '<div class="x"><section><table><tr><td>cell</td></tr></table><a href="/x">link</a><u>u</u><sup>2</sup><button>btn</button><select><option>opt</option></select><video src="v.mp4"></video><canvas></canvas><hr><font>f</font></section></div>';
    const out = dom(sanitizePageHtml(html, []));
    expect(tags(out)).toEqual([]);
    expect(out.textContent).toContain("cell");
    expect(out.textContent).toContain("link");
  });

  test("US-014-AC1: spans are kept only with dir or lang, and keep only those two attributes", () => {
    const html = '<p><span dir="rtl" lang="ar" class="c" style="color:red" title="t">ع</span><span class="plain">plain</span><span lang="en">en</span><span dir="sideways">bad dir</span></p>';
    const out = dom(sanitizePageHtml(html, []));
    const spans = Array.from(out.querySelectorAll("span"));
    expect(spans.map((s) => s.getAttributeNames().sort())).toEqual([["dir", "lang"], ["lang"]]);
    expect(out.textContent).toBe("عplainenbad dir");
  });

  test("US-014-AC1: images are kept only when they are images from the extraction, with src and alt only", () => {
    const html = `<p><img src="${IMG}" alt="Slide 1" class="thumb" data-src="${IMG}" width="10"><img src="https://evil.example/x.png"><img src="${IMG}?format=300w"><img data-src="${IMG}"></p>`;
    const out = dom(sanitizePageHtml(html, [IMG]));
    const imgs = Array.from(out.querySelectorAll("img"));
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual([IMG]);
    expect(imgs[0].getAttributeNames().sort()).toEqual(["alt", "src"]);
    expect(dom(sanitizePageHtml(html, [])).querySelectorAll("img").length).toBe(0);
  });

  test("US-014-AC1: every attribute beginning with on is removed, and no other attribute survives on any element", () => {
    const html = '<h1 onclick="x()" id="a" style="s">t</h1><p ONMOUSEOVER="x()" class="c" data-x="1">p</p><blockquote onfocus="x()" cite="u">q</blockquote>';
    const out = dom(sanitizePageHtml(html, []));
    expect(attrs(out)).toEqual([]);
  });

  test("US-014-AC1: the extracted fixture page keeps its text exactly as stored", () => {
    const out = dom(sanitizePageHtml(DOA.html, DOA.images));
    expect(out.textContent).toBe(dom(DOA.html).textContent);
    expect(tags(out).every((t) => ALLOWED_ELEMENTS.has(t))).toBe(true);
  });
});

describe("US-014-AC2: the hostile fixture", () => {
  test("US-014-AC2: no script, inline handler, iframe or javascript: link is left in the output", () => {
    const html = sanitizePageHtml(HOSTILE, []);
    const out = dom(html);
    expect(out.querySelectorAll("script, iframe, object, embed, svg, form, input, style, a").length).toBe(0);
    expect(attrs(out).filter((a) => /\[on/i.test(a))).toEqual([]);
    expect(html.toLowerCase()).not.toContain("javascript:");
    expect(html).not.toContain("__revampSentinel");
    expect(out.textContent).toContain("Safe text stays.");
  });
});

describe("US-014-AC3: links are plain text", () => {
  test("US-014-AC3: a link becomes its text, with no element left to click", () => {
    const out = dom(sanitizePageHtml('<p>Go <a href="https://www.example.test/x" target="_blank">to the site</a> now.</p>', []));
    expect(out.querySelectorAll("a, [href]").length).toBe(0);
    expect(out.textContent).toBe("Go to the site now.");
  });
});

describe("US-013-AC3 (sanitiser half): Arabic runs are marked right-to-left", () => {
  test("US-013-AC3: each Arabic run is wrapped in a span with dir rtl and lang ar, and the text is unchanged", () => {
    const out = dom(sanitizePageHtml(DOA.html, DOA.images));
    const spans = Array.from(out.querySelectorAll('span[dir="rtl"][lang="ar"]'));
    expect(spans.length).toBeGreaterThan(5);
    for (const s of spans) expect(s.textContent).toMatch(/^[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/);
    // Nothing Arabic is left outside a marked span.
    const outside = Array.from(out.querySelectorAll("*")).flatMap((e) =>
      Array.from(e.childNodes).filter((n) => n.nodeType === 3 && !(e.localName === "span" && e.getAttribute("lang") === "ar")).map((n) => n.nodeValue ?? ""),
    );
    expect(outside.join("")).not.toMatch(/[؀-ۿ]/);
    expect(out.textContent).toBe(dom(DOA.html).textContent);
  });

  test("US-013-AC3: a mixed line keeps its parts in order; joined back they equal the stored string", () => {
    const stored = "Glory be to You (سُبْحَانَكَ لَا عِلْمَ) — 2:32";
    const out = dom(sanitizePageHtml(`<p>${stored}</p>`, []));
    expect(out.textContent).toBe(stored);
    expect(Array.from(out.querySelectorAll('span[lang="ar"]'), (s) => s.textContent)).toEqual(["سُبْحَانَكَ لَا عِلْمَ"]);
  });

  test("US-013-AC3: text already in a span with lang ar is not wrapped twice", () => {
    const out = dom(sanitizePageHtml('<p><span dir="rtl" lang="ar">بِسْمِ</span></p>', []));
    expect(out.querySelectorAll("span").length).toBe(1);
  });
});
