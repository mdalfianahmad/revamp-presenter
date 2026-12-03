/**
 * The one sanitiser for fetched HTML (US-014). Host and audience both get its output: the host
 * text view renders it, and it is the `html` of a text payload the audience renders (where
 * session 3's renderer checks it again).
 *
 * Kept: headings, paragraphs, line breaks, lists, blockquotes, emphasis, spans with `dir` or
 * `lang`, and images that the extraction found (US-014-AC1). Every other element is removed:
 * code and embedded content with everything inside it, anything else (a link, a div) is
 * replaced by its children, so a link is plain text (AC3). No attribute survives except `dir`
 * and `lang` on spans and `src` and `alt` on images; every `on*` attribute goes (AC1, AC2).
 *
 * Arabic runs are wrapped in `<span dir="rtl" lang="ar">` so they render right-to-left in the
 * Arabic font (US-013-AC3). Text nodes are only split at run boundaries, never changed: joined
 * back they equal the stored string (PRD "Text rule").
 *
 * Library: `dompurify` (contract test `tests/contract/us-014-dompurify.spec.ts`).
 */
import DOMPurify from "dompurify";

export const ALLOWED_ELEMENTS: ReadonlySet<string> = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "ul", "ol", "li", "blockquote", "em", "strong", "i", "b", "span", "img",
]);

/** Elements dropped with everything inside them. */
const DROPPED_WITH_CONTENT = [
  "script", "style", "template", "noscript", "iframe", "frame", "frameset", "object", "embed", "applet", "svg", "math",
  "head", "title", "textarea", "select", "option", "video", "audio", "canvas", "map", "form", "input", "button",
];

const DIRS = new Set(["rtl", "ltr", "auto"]);
const LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

/** One Arabic-script character (Arabic, Supplement, Extended-A, Presentation Forms A and B). */
const ARABIC = "\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF";
/** A run starts and ends with an Arabic character; spaces, punctuation and digits may sit inside. */
const ARABIC_RUN = new RegExp(`[${ARABIC}](?:[${ARABIC}\\s\\p{P}\\p{N}]*[${ARABIC}])?`, "gu");
const HAS_ARABIC = new RegExp(`[${ARABIC}]`, "u");

let purifier: ReturnType<typeof DOMPurify> | null = null;
let allowedImages: ReadonlySet<string> = new Set();

function instance(): ReturnType<typeof DOMPurify> {
  if (purifier) return purifier;
  const p = DOMPurify(window);
  p.addHook("uponSanitizeAttribute", (node, data) => {
    const name = data.attrName.toLowerCase();
    const tag = node.nodeName.toLowerCase();
    let keep = false;
    if (tag === "span" && name === "dir") keep = DIRS.has(data.attrValue);
    else if (tag === "span" && name === "lang") keep = LANG.test(data.attrValue);
    else if (tag === "img" && name === "src") keep = allowedImages.has(data.attrValue);
    else if (tag === "img" && name === "alt") keep = true;
    data.keepAttr = keep;
    if (!keep) data.forceKeepAttr = undefined;
  });
  p.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    // An image that is not one the extraction found goes entirely.
    if (el.localName === "img" && !el.hasAttribute("src")) el.remove();
  });
  purifier = p;
  return p;
}

/** Replace every span without `dir` or `lang` by its children. */
function unwrapPlainSpans(root: DocumentFragment): void {
  for (const span of Array.from(root.querySelectorAll("span"))) {
    if (span.hasAttribute("dir") || span.hasAttribute("lang")) continue;
    span.replaceWith(...Array.from(span.childNodes));
  }
}

/** Wrap each Arabic run of every text node that is not already inside an Arabic span. */
function markArabic(root: DocumentFragment): void {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  for (const text of texts) {
    const value = text.nodeValue ?? "";
    if (!HAS_ARABIC.test(value)) continue;
    if (text.parentElement?.closest('span[lang="ar"]')) continue;
    const parts: Node[] = [];
    let at = 0;
    for (const m of value.matchAll(ARABIC_RUN)) {
      const start = m.index ?? 0;
      if (start > at) parts.push(doc.createTextNode(value.slice(at, start)));
      const span = doc.createElement("span");
      span.setAttribute("dir", "rtl");
      span.setAttribute("lang", "ar");
      span.appendChild(doc.createTextNode(m[0]));
      parts.push(span);
      at = start + m[0].length;
    }
    if (at < value.length) parts.push(doc.createTextNode(value.slice(at)));
    text.replaceWith(...parts);
  }
}

/** Sanitise fetched HTML. `images` are the image URLs the extraction found (the only ones kept). */
export function sanitizePageHtml(html: string, images: readonly string[]): string {
  const p = instance();
  allowedImages = new Set(images);
  try {
    const fragment = p.sanitize(html, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS],
      ALLOWED_ATTR: ["dir", "lang", "src", "alt"],
      // Checked by the hook above; without this DOMPurify would test their values as URLs.
      ADD_URI_SAFE_ATTR: ["dir", "lang", "alt"],
      FORBID_CONTENTS: DROPPED_WITH_CONTENT,
      KEEP_CONTENT: true,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      ALLOWED_URI_REGEXP: /^https?:/i,
      RETURN_DOM_FRAGMENT: true,
    });
    if (!fragment) return "";
    unwrapPlainSpans(fragment);
    markArabic(fragment);
    const box = fragment.ownerDocument.createElement("div");
    box.appendChild(fragment);
    return box.innerHTML;
  } finally {
    allowedImages = new Set();
  }
}
