// Test helper (session 7): the real bundled Quran files read from the repo (read only), and the
// loader run on them once per test file.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DATA_FILES } from "../../../src/quran/files";
import { buildQuran, type QuranData } from "../../../src/quran/loader";

export const ROOT = resolve(import.meta.dirname, "../../..");

/** The exact bytes of a repo file. */
export const repoBytes = (path: string): Uint8Array => new Uint8Array(readFileSync(resolve(ROOT, path)));
export const repoText = (path: string): string => readFileSync(resolve(ROOT, path), "utf8");

/** Every bundled data file by its path in the bundle, as the in-memory bridge serves them. */
export function bundledFiles(): Record<string, Uint8Array> {
  return Object.fromEntries(Object.values(DATA_FILES).map((p) => [p, repoBytes(p)]));
}

let cached: QuranData | undefined;
/** The loader's result on the real files (parsed once). */
export function realQuran(): QuranData {
  cached ??= buildQuran({
    text: repoText(DATA_FILES.text),
    translation: repoText(DATA_FILES.translation),
    metadata: repoText(DATA_FILES.metadata),
  });
  return cached;
}
