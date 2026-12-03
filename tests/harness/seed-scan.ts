/**
 * US-041-AC8 helper: finds seeded URLs and seeded resource labels written as literals in source
 * files other than the seed. Pure, so a test can point it at a temporary folder.
 *
 * Labels: a script file is parsed with the TypeScript compiler, and every piece of text a screen
 * can show is checked: string literals, template literal text, JSX text and JSX attribute
 * strings. Comments and identifiers are not text a screen shows and are not checked. A label
 * counts when it stands as its own word in that text (not inside READY, READ-ONLY, CONFIG-READ
 * or REVAMP.SG). Other files (CSS, HTML) are checked as raw text for quoted or tag-wrapped labels.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import ts from "typescript";
import { flattenTree } from "../../src/nav/model";
import { seedConfig } from "../../src/config/seed";

export interface Finding {
  file: string;
  literal: string;
  kind: "url" | "label";
}

const SOURCE_EXT = [".ts", ".tsx", ".js", ".jsx", ".html", ".css"];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (SOURCE_EXT.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

/** The strings the seed owns: every seeded URL, and every seeded label except the root's ("Home" is also a rail button). */
export function seededStrings(): { urls: string[]; labels: string[] } {
  const config = seedConfig();
  const nodes = flattenTree(config.resources);
  const urls = new Set<string>([config.sunnah.url]);
  const labels = new Set<string>();
  for (const { node, depth } of nodes) {
    const url = (node as { url?: unknown }).url;
    if (typeof url === "string") urls.add(url);
    if (depth > 0) labels.add(node.label);
  }
  return { urls: [...urls], labels: [...labels] };
}

export function findSeedLiterals(root: string, allowedFiles: string[]): Finding[] {
  const { urls, labels } = seededStrings();
  const allowed = new Set(allowedFiles.map((f) => join(root, f)));
  const found: Finding[] = [];
  for (const file of walk(root)) {
    if (allowed.has(file)) continue;
    const text = readFileSync(file, "utf8");
    for (const url of urls) if (text.includes(url)) found.push({ file: relative(root, file), literal: url, kind: "url" });
    // A bare host such as www.revamp.sg is part of a seeded URL too.
    if (text.includes("revamp.sg/") || text.includes("//www.revamp.sg")) found.push({ file: relative(root, file), literal: "revamp.sg", kind: "url" });
    for (const label of labels) {
      if (labelIn(file, text, label)) found.push({ file: relative(root, file), literal: label, kind: "label" });
    }
  }
  return found;
}

const SCRIPT_EXT = new Set([".ts", ".tsx", ".js", ".jsx"]);

/** Every piece of text in a script that can reach a screen: strings, template text, JSX text. */
export function shownTexts(file: string, text: string): string[] {
  const ext = extname(file);
  const kind = ext === ".tsx" ? ts.ScriptKind.TSX : ext === ".jsx" ? ts.ScriptKind.JSX : ext === ".js" ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, kind);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      out.push(node.text);
    } else if (ts.isJsxText(node)) {
      out.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

/** A character that continues a word or token: a label next to one is part of something longer. */
const TOKEN_CHAR = /[\p{L}\p{N}_.-]/u;

/** True when `label` stands as its own word somewhere in `shown` (whitespace runs count as one space). */
export function containsLabel(shown: string, label: string): boolean {
  const text = shown.replace(/\s+/g, " ");
  for (let at = text.indexOf(label); at !== -1; at = text.indexOf(label, at + 1)) {
    const before = at === 0 ? "" : text[at - 1];
    const after = text[at + label.length] ?? "";
    if (!TOKEN_CHAR.test(before) && !TOKEN_CHAR.test(after)) return true;
  }
  return false;
}

function labelIn(file: string, text: string, label: string): boolean {
  if (SCRIPT_EXT.has(extname(file))) return shownTexts(file, text).some((t) => containsLabel(t, label));
  // CSS and HTML: a quoted label (CSS `content: "..."`, an attribute), or HTML text between tags.
  if (['"', "'", "`"].some((q) => text.includes(`${q}${label}${q}`))) return true;
  if (extname(file) !== ".html") return false;
  return text.split(/<[^>]*>/).some((t) => containsLabel(t, label));
}
