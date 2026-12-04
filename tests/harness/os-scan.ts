/**
 * Finds code that branches on the operating system, for the US-048-AC2 repo test. Pure functions
 * over file text, so the scan itself can be shown to fail on bad input.
 *
 * Rust: the predicate of `#[cfg(...)]`, `cfg!(...)` and the first argument of `cfg_attr(...)`
 * naming `target_os`, `target_family`, `windows` or `unix`; `std::env::consts::OS` / `FAMILY`.
 * TypeScript: `navigator.platform`, `navigator.userAgent`, `navigator.userAgentData`,
 * `process.platform`, `os.platform()`, `os.type()` and the Tauri OS plugin.
 */

/** The text inside the parentheses that open at `open` (balanced), or null. */
function balanced(text: string, open: number): string | null {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return null;
}

/** The first top-level comma-separated argument of `args`. */
function firstArgument(args: string): string {
  let depth = 0;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "(") depth++;
    else if (args[i] === ")") depth--;
    else if (args[i] === "," && depth === 0) return args.slice(0, i);
  }
  return args;
}

const OS_PREDICATE = /\btarget_os\b|\btarget_family\b|\bwindows\b|\bunix\b/;

/** Line numbers (1-based) of Rust OS checks in `text`. */
export function rustOsChecks(text: string): number[] {
  const lines: number[] = [];
  const lineOf = (index: number) => text.slice(0, index).split("\n").length;
  const opener = /#!?\[\s*(cfg_attr|cfg)\s*\(|\bcfg!\s*\(/g;
  for (let m = opener.exec(text); m; m = opener.exec(text)) {
    const open = m.index + m[0].length - 1;
    const inside = balanced(text, open);
    if (inside === null) continue;
    const predicate = m[1] === "cfg_attr" ? firstArgument(inside) : inside;
    if (OS_PREDICATE.test(predicate)) lines.push(lineOf(m.index));
  }
  const consts = /\bconsts::(OS|FAMILY)\b/g;
  for (let m = consts.exec(text); m; m = consts.exec(text)) lines.push(lineOf(m.index));
  return [...new Set(lines)].sort((a, b) => a - b);
}

const TS_OS_CHECK = /\bnavigator\s*\.\s*(platform|userAgent|userAgentData)\b|\bprocess\s*\.\s*platform\b|\bos\s*\.\s*(platform|type)\s*\(|@tauri-apps\/plugin-os/;

/** Line numbers (1-based) of TypeScript OS checks in `text`. */
export function tsOsChecks(text: string): number[] {
  return text
    .split("\n")
    .map((line, i) => (TS_OS_CHECK.test(line) ? i + 1 : 0))
    .filter((n) => n > 0);
}

/** The file paths listed in the first column of the table in docs/PLATFORM.md. */
export function platformFiles(markdown: string): string[] {
  return markdown
    .split("\n")
    .filter((l) => l.trim().startsWith("|"))
    .map((l) => /^\|\s*`([^`]+)`/.exec(l.trim())?.[1])
    .filter((p): p is string => p !== undefined);
}

/** Every OS check outside the allowed files, as `path:line`. */
export function osChecksOutside(files: { path: string; text: string }[], allowed: string[]): string[] {
  const out: string[] = [];
  for (const { path, text } of files) {
    if (allowed.includes(path)) continue;
    const lines = path.endsWith(".rs") ? rustOsChecks(text) : /\.(ts|tsx|js|mjs)$/.test(path) ? tsOsChecks(text) : [];
    for (const n of lines) out.push(`${path}:${n}`);
  }
  return out;
}
