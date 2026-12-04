/**
 * App versions are MAJOR.MINOR.PATCH, numbers only (PRD area J). Compared numerically per part,
 * so 0.10.0 is newer than 0.9.0 (US-045-AC9).
 */
export type Version = readonly [number, number, number];

const SHAPE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** The three parts of `text`, or `null` when it is not exactly MAJOR.MINOR.PATCH. */
export function parseVersion(text: unknown): Version | null {
  if (typeof text !== "string") return null;
  const m = SHAPE.exec(text);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3])] as const;
  return parts.every(Number.isSafeInteger) ? parts : null;
}

export function isVersion(text: unknown): text is string {
  return parseVersion(text) !== null;
}

/** Negative when `a` is older than `b`, zero when equal, positive when newer. Throws on a bad version. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new Error(`not a MAJOR.MINOR.PATCH version: ${pa ? b : a}`);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

export function isNewer(candidate: string, running: string): boolean {
  return compareVersions(candidate, running) > 0;
}
