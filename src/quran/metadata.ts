/**
 * Tanzil metadata (`DATA_FILES.metadata`): surah names and verse counts, and the 30 juz start
 * points. Read from the file; nothing here is a literal (US-019-AC7, US-021-AC3). Attribute
 * values are decoded as XML defines (entities) and otherwise kept exactly.
 */
export interface SurahMeta {
  index: number;
  ayas: number;
  /** Arabic name, as stored. */
  name: string;
  /** Transliterated name, as stored. */
  tname: string;
}

export interface JuzStart {
  index: number;
  surah: number;
  ayah: number;
}

export interface QuranMetadata {
  surahs: SurahMeta[];
  juz: JuzStart[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(value: string): string {
  let out = "";
  let i = 0;
  while (i < value.length) {
    const amp = value.indexOf("&", i);
    if (amp === -1) return out + value.slice(i);
    const semi = value.indexOf(";", amp);
    out += value.slice(i, amp);
    const ref = semi === -1 ? "" : value.slice(amp + 1, semi);
    if (ref in ENTITIES) out += ENTITIES[ref];
    else if (ref.startsWith("#x")) out += String.fromCodePoint(parseInt(ref.slice(2), 16));
    else if (ref.startsWith("#")) out += String.fromCodePoint(parseInt(ref.slice(1), 10));
    else throw new Error(`QURAN-DATA: unknown entity in metadata`);
    i = semi + 1;
  }
  return out;
}

const ATTRIBUTE = /([A-Za-z_][\w.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Every `<tag ...>` element's attributes, in document order. */
function elements(xml: string, tag: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  const open = `<${tag}`;
  let at = xml.indexOf(open);
  while (at !== -1) {
    const after = xml[at + open.length];
    const end = xml.indexOf(">", at);
    if (end === -1) break;
    if (after === " " || after === "\t" || after === "\n" || after === "\r" || after === "/" || after === ">") {
      const attrs: Record<string, string> = {};
      for (const m of xml.slice(at + open.length, end).matchAll(ATTRIBUTE)) attrs[m[1]] = decode(m[2] ?? m[3] ?? "");
      out.push(attrs);
    }
    at = xml.indexOf(open, end);
  }
  return out;
}

const int = (v: string | undefined): number => (v !== undefined && /^\d+$/.test(v) ? Number(v) : NaN);

export function parseMetadata(xml: string): QuranMetadata {
  const surahs = elements(xml, "sura").map((a) => ({ index: int(a.index), ayas: int(a.ayas), name: a.name ?? "", tname: a.tname ?? "" }));
  const juz = elements(xml, "juz").map((a) => ({ index: int(a.index), surah: int(a.sura), ayah: int(a.aya) }));
  return { surahs, juz };
}
