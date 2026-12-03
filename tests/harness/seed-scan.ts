/**
 * US-041-AC8 helper: finds seeded URLs and seeded resource labels written as literals in source
 * files other than the seed. Pure, so a test can point it at a temporary folder.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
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
      for (const quote of ['"', "'", "`"]) {
        if (text.includes(`${quote}${label}${quote}`)) found.push({ file: relative(root, file), literal: label, kind: "label" });
      }
    }
  }
  return found;
}
