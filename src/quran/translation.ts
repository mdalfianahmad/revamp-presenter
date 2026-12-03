/**
 * Tanzil translation file (`surah|ayah|text` lines, then a `#` comment footer). A line that is
 * empty or starts with `#` is not a verse (US-019-AC4). The text is everything after the second
 * `|`, kept exactly (US-019-AC3); a line break (LF, or CRLF) ends a line and is not part of it.
 */

/** Verse text by `surah:ayah`. */
export function parseTranslation(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end === -1) end = text.length;
    let line = text.slice(start, end);
    if (line.endsWith("\r")) line = line.slice(0, -1);
    start = end + 1;
    if (line.length === 0 || line.startsWith("#")) continue;
    const first = line.indexOf("|");
    const second = first === -1 ? -1 : line.indexOf("|", first + 1);
    if (second === -1) continue;
    out.set(`${line.slice(0, first)}:${line.slice(first + 1, second)}`, line.slice(second + 1));
  }
  return out;
}
