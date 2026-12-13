/**
 * Built-output scan for the tablet page (US-052-AC14): reads the production bundle's `remote.html`,
 * follows every script and style file it names (transitively), and reports each browser feature
 * that is newer than the baseline. The baseline is Chrome for Android 105 (PRD 8.5, "Tablet
 * displays"), the same `chrome105` target the app is built for. Pure functions over file text, so
 * the checker itself can be tested against bad input.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const BASELINE_CHROME = 105;

interface Feature {
  name: string;
  /** First Chrome version with it. */
  chrome: number;
  pattern: RegExp;
}

/** Features newer than the baseline that a build could carry. Each has a version above BASELINE_CHROME. */
export const NEWER_JS: Feature[] = [
  { name: "Array.prototype.toSorted", chrome: 110, pattern: /\.toSorted\(/ },
  { name: "Array.prototype.toReversed", chrome: 110, pattern: /\.toReversed\(/ },
  { name: "Array.prototype.toSpliced", chrome: 110, pattern: /\.toSpliced\(/ },
  { name: "String.prototype.isWellFormed", chrome: 111, pattern: /\.(isWellFormed|toWellFormed)\(/ },
  { name: "ArrayBuffer.prototype.transfer", chrome: 114, pattern: /\.transferToFixedLength\(|\.transfer\(\s*\)/ },
  { name: "Object.groupBy / Map.groupBy", chrome: 117, pattern: /\b(Object|Map)\.groupBy\(/ },
  { name: "Promise.withResolvers", chrome: 119, pattern: /\bPromise\.withResolvers\(/ },
  { name: "Array.fromAsync", chrome: 121, pattern: /\bArray\.fromAsync\(/ },
  { name: "Set methods (union, intersection, ...)", chrome: 122, pattern: /\.(symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom)\(/ },
  { name: "Iterator helpers", chrome: 122, pattern: /\bIterator\.from\(/ },
  { name: "AbortSignal.any", chrome: 116, pattern: /\bAbortSignal\.any\(/ },
  { name: "URL.canParse", chrome: 120, pattern: /\bURL\.canParse\(/ },
  // react-dom carries a call of this form for <ViewTransition>, which this page never renders; a call of any other form is flagged.
  { name: "document.startViewTransition", chrome: 111, pattern: /\bstartViewTransition\((?!\{update:function)/ },
  { name: "Popover API", chrome: 114, pattern: /\b(showPopover|hidePopover|togglePopover)\(/ },
  { name: "scheduler.yield", chrome: 129, pattern: /\bscheduler\.yield\(/ },
  { name: "Promise.try", chrome: 128, pattern: /\bPromise\.try\(/ },
  { name: "RegExp.escape", chrome: 136, pattern: /\bRegExp\.escape\(/ },
  { name: "Float16Array", chrome: 135, pattern: /\bFloat16Array\b/ },
];

export const NEWER_CSS: Feature[] = [
  { name: "dvh, svh and lvh units", chrome: 108, pattern: /\d(dvh|svh|lvh|dvw|svw|lvw|dvmin|dvmax)\b/ },
  { name: "color-mix()", chrome: 111, pattern: /\bcolor-mix\(/ },
  { name: "CSS nesting", chrome: 112, pattern: /\{[^{}@]*[;{]\s*&[\s.:#[>+~]/ },
  { name: "text-wrap", chrome: 114, pattern: /(^|[;{\s])text-wrap\s*:/ },
  { name: "@starting-style", chrome: 117, pattern: /@starting-style\b/ },
  { name: "subgrid", chrome: 117, pattern: /\bsubgrid\b/ },
  { name: "@scope", chrome: 118, pattern: /@scope\b/ },
  { name: "light-dark()", chrome: 123, pattern: /\blight-dark\(/ },
  { name: "field-sizing", chrome: 123, pattern: /\bfield-sizing\s*:/ },
  { name: "anchor positioning", chrome: 125, pattern: /\banchor-name\s*:|\banchor\(/ },
  { name: ":popover-open", chrome: 114, pattern: /:popover-open\b/ },
];

/** Names of built files a file's text mentions, followed transitively from `entry`. */
export function reachable(dist: string, entry: string, read: (path: string) => string | undefined = (p) => (existsSync(p) ? readFileSync(p, "utf8") : undefined)): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    const path = file === entry ? join(dist, file) : join(dist, "assets", file);
    const text = read(path);
    if (text === undefined) continue;
    seen.add(file);
    for (const m of text.matchAll(/[A-Za-z0-9_.-]+\.(?:js|css)\b/g)) if (read(join(dist, "assets", m[0])) !== undefined) queue.push(m[0]);
  }
  return [...seen].sort();
}

/** Every feature newer than the baseline that `text` (a built .js or .css file) uses. */
export function newerThanBaseline(file: string, text: string): string[] {
  const list = file.endsWith(".css") ? NEWER_CSS : file.endsWith(".js") ? NEWER_JS : [];
  return list.filter((f) => f.chrome > BASELINE_CHROME && f.pattern.test(text)).map((f) => `${file}: ${f.name} (Chrome ${f.chrome})`);
}
