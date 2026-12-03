/**
 * Reads docs/TARGETS.md and the manifests, for the US-004 repo tests.
 * Pure functions so the checker itself can be tested against bad input (it must be able to fail).
 */

export interface Table {
  header: string[];
  rows: string[][];
}

/** The first markdown table that follows the heading whose text starts with `heading`. */
export function tableAfterHeading(markdown: string, heading: string): Table | undefined {
  const lines = markdown.split("\n");
  const start = lines.findIndex((l) => /^#{2,4} /.test(l) && l.replace(/^#+ /, "").startsWith(heading));
  if (start < 0) return undefined;
  const tableLines: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (/^#{1,4} /.test(l)) break;
    if (l.trim().startsWith("|")) tableLines.push(l.trim());
    else if (tableLines.length > 0) break;
  }
  if (tableLines.length < 2) return undefined;
  const cells = (l: string) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  return { header: cells(tableLines[0]), rows: tableLines.slice(2).map(cells) };
}

/** Names under `[dependencies]` in a Cargo.toml (not dev or build dependencies). */
export function cargoDependencies(toml: string): string[] {
  const out: string[] = [];
  let inDeps = false;
  for (const raw of toml.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inDeps = line === "[dependencies]";
      continue;
    }
    const m = inDeps && /^([A-Za-z0-9_-]+)\s*=/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

export interface DependencyRow {
  name: string;
  manifest: string;
  contractTest: string;
}

/** Every listed dependency that is missing from TARGETS.md or whose contract test is not usable. */
export function uncontractedDependencies(
  deps: { name: string; manifest: string }[],
  rows: DependencyRow[],
  readTest: (path: string) => string | undefined,
): string[] {
  const problems: string[] = [];
  for (const dep of deps) {
    const row = rows.find((r) => r.name === dep.name && r.manifest === dep.manifest);
    if (!row) {
      problems.push(`${dep.manifest}: ${dep.name} is not listed in docs/TARGETS.md`);
      continue;
    }
    const paths = row.contractTest.split(",").map((p) => p.trim().replace(/`/g, "")).filter(Boolean);
    if (paths.length === 0) {
      problems.push(`${dep.name}: no contract test named`);
      continue;
    }
    for (const p of paths) {
      const src = readTest(p);
      if (src === undefined) problems.push(`${dep.name}: contract test ${p} does not exist`);
      else if (!src.includes(dep.name)) problems.push(`${dep.name}: contract test ${p} never mentions it`);
    }
  }
  return problems;
}
