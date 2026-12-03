/**
 * Parses SPIKES.md and the "Decisions for Alfian" section of NOTES.md, for the US-005 repo tests.
 *
 * SPIKES.md format (one entry per spike):
 *   ## Spike (x): title
 *   **Field:** value            (one line per field)
 *   ### Manual test script, macOS
 *   1. step ...
 *   ### Manual test script, Windows
 *   1. step ...
 */

export interface SpikeEntry {
  id: string;
  fields: Record<string, string>;
  /** Subsection title -> its numbered steps (text after "n. "), in order. */
  scripts: Record<string, string[]>;
  /** Subsection titles in order. */
  subsections: string[];
  /** Numbers of the numbered lines per subsection, to check they run 1..n. */
  numbering: Record<string, number[]>;
}

export function parseSpikes(md: string): SpikeEntry[] {
  const entries: SpikeEntry[] = [];
  let cur: SpikeEntry | undefined;
  let sub: string | undefined;
  for (const line of md.split("\n")) {
    const h2 = /^## Spike \(([a-z])\)/.exec(line);
    if (h2) {
      cur = { id: h2[1], fields: {}, scripts: {}, subsections: [], numbering: {} };
      entries.push(cur);
      sub = undefined;
      continue;
    }
    if (/^## /.test(line)) {
      cur = undefined;
      continue;
    }
    if (!cur) continue;
    const h3 = /^### (.+)$/.exec(line);
    if (h3) {
      sub = h3[1].trim();
      cur.subsections.push(sub);
      cur.scripts[sub] = [];
      cur.numbering[sub] = [];
      continue;
    }
    const field = /^\*\*([^*]+):\*\*\s*(.*)$/.exec(line);
    if (field && !sub) {
      cur.fields[field[1].trim()] = field[2].trim();
      continue;
    }
    const step = /^(\d+)\. (.+)$/.exec(line);
    if (step && sub) {
      cur.scripts[sub].push(step[2]);
      cur.numbering[sub].push(Number(step[1]));
    }
  }
  return entries;
}

/** Problems with a spike's manual scripts (US-005-AC4): both OSes, last, numbered 1..n, n <= 10. */
export function manualScriptProblems(e: SpikeEntry): string[] {
  const want = ["Manual test script, macOS", "Manual test script, Windows"];
  const problems: string[] = [];
  const last = e.subsections.slice(-2);
  if (last.join("|") !== want.join("|")) problems.push(`(${e.id}) must end with: ${want.join(", ")}`);
  for (const w of want) {
    const nums = e.numbering[w] ?? [];
    if (nums.length === 0) problems.push(`(${e.id}) ${w}: no numbered steps`);
    if (nums.length > 10) problems.push(`(${e.id}) ${w}: ${nums.length} steps, more than 10`);
    if (nums.some((n, i) => n !== i + 1)) problems.push(`(${e.id}) ${w}: steps not numbered 1..n`);
  }
  return problems;
}

/** Lines of the "Decisions for Alfian" section of NOTES.md. */
export function decisionLines(notes: string): string[] {
  const m = /## Decisions for Alfian\n([\s\S]*?)(?=\n## )/.exec(notes);
  return m ? m[1].split("\n").filter((l) => l.startsWith("- ")) : [];
}

/** US-005-AC5: every entry states conflicts; each conflict has a matching decision line, and vice versa. */
export function conflictProblems(entries: SpikeEntry[], decisions: string[]): string[] {
  const problems: string[] = [];
  for (const e of entries) {
    const c = e.fields["Conflicts with brief"];
    const tag = `S1 · Spike (${e.id})`;
    const decided = decisions.filter((d) => d.startsWith(`- ${tag}`));
    if (c === undefined || c === "") problems.push(`(${e.id}) has no "Conflicts with brief" line`);
    else if (/^none\b/i.test(c)) {
      if (decided.length > 0) problems.push(`(${e.id}) says none but NOTES.md has a decision for it`);
    } else if (decided.length === 0) problems.push(`(${e.id}) conflict is not in NOTES.md "Decisions for Alfian" as "${tag}"`);
  }
  return problems;
}
