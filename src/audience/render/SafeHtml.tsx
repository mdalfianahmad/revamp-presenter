/**
 * Renders the text payload's HTML as React elements, element by element, from a fixed list of
 * text elements and the `dir` and `lang` attributes only. Nothing is ever set as raw HTML, so
 * even a payload that was not sanitised cannot run script, load anything or show a link.
 * Text nodes are passed through exactly as stored (PRD "Text rule").
 *
 * Parsing uses `DOMParser` (an inert document: scripts do not run, images do not load);
 * contract test `tests/contract/us-033-domparser.spec.ts`.
 */
import { createElement, memo, type ReactNode } from "react";

const ALLOWED = new Set([
  "p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "span", "div",
  "ul", "ol", "li", "blockquote", "sup", "sub", "small", "hr", "section", "article",
]);
/** Elements dropped with everything inside them. */
const DROPPED = new Set(["script", "style", "template", "noscript", "iframe", "object", "embed", "svg", "math", "head", "title"]);
const ATTRS = ["dir", "lang"] as const;
const DIRS = new Set(["rtl", "ltr", "auto"]);
const LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;
const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

function convert(node: Node, key: string): ReactNode {
  if (node.nodeType === TEXT_NODE) return node.nodeValue;
  if (node.nodeType !== ELEMENT_NODE) return null;
  const el = node as Element;
  const tag = el.localName;
  if (DROPPED.has(tag)) return null;
  const children = Array.from(el.childNodes, (c, i) => convert(c, `${key}.${i}`));
  if (!ALLOWED.has(tag)) return children;
  const props: Record<string, string> = { key };
  for (const name of ATTRS) {
    const value = el.getAttribute(name);
    if (value === null) continue;
    if (name === "dir" && DIRS.has(value)) props.dir = value;
    if (name === "lang" && LANG.test(value)) props.lang = value;
  }
  return createElement(tag, props, ...(tag === "br" || tag === "hr" ? [] : children));
}

/**
 * Memoised (S33-lag): a scroll or zoom step gives the same HTML, and parsing a whole page again for
 * every step is most of the work of a step on a tablet.
 */
export const SafeHtml = memo(function SafeHtml({ html }: { html: string }) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return <>{Array.from(doc.body.childNodes, (c, i) => convert(c, String(i)))}</>;
});
