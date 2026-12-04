/**
 * Reads GitHub Actions workflow files and answers "would this event start this workflow?",
 * for the US-006 repo tests. Pure functions, so the checks can be tested against bad input.
 *
 * Path filter semantics follow GitHub's filter pattern cheat sheet: `*` matches any
 * characters except `/`, `**` matches any characters including `/`, `?` one character.
 * A file is ignored if it matches any `paths-ignore` pattern; the workflow runs if at least
 * one changed file is not ignored. Path filters are not evaluated for tag pushes.
 */
import { parse } from "yaml";

export type Workflow = {
  name?: string;
  on: Record<string, unknown>;
  concurrency?: { group?: string; "cancel-in-progress"?: boolean } | string;
  jobs: Record<string, { "runs-on"?: string | string[]; steps?: { uses?: string; with?: Record<string, unknown>; run?: string; env?: Record<string, unknown> }[] }>;
};

export function parseWorkflow(text: string): Workflow {
  const raw = parse(text) as Record<string, unknown>;
  // YAML 1.1 parsers read a bare `on:` key as boolean true; the `yaml` package (1.2) keeps "on".
  let on = raw.on ?? raw.true;
  if (typeof on === "string") on = { [on]: null };
  if (Array.isArray(on)) on = Object.fromEntries(on.map((e) => [e, null]));
  return { ...(raw as object), on: (on ?? {}) as Record<string, unknown> } as Workflow;
}

export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

const asList = (v: unknown): string[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v.map(String) : [String(v)]);

export interface PushEvent {
  kind: "push";
  branch?: string;
  tag?: string;
  files: string[];
}
export interface PullRequestEvent {
  kind: "pull_request";
  files: string[];
}
export type GitEvent = PushEvent | PullRequestEvent;

function refMatches(filter: Record<string, unknown>, key: "branches" | "tags", value: string | undefined): boolean {
  const include = asList(filter[key]);
  const ignore = asList(filter[`${key}-ignore`]);
  if (value === undefined) return false;
  if (include.length > 0) return include.some((p) => globToRegExp(p).test(value));
  if (ignore.length > 0) return !ignore.some((p) => globToRegExp(p).test(value));
  return true;
}

function pathsMatch(filter: Record<string, unknown>, files: string[]): boolean {
  const ignore = asList(filter["paths-ignore"]).map(globToRegExp);
  const include = asList(filter.paths).map(globToRegExp);
  if (include.length > 0) return files.some((f) => include.some((r) => r.test(f)));
  if (ignore.length > 0) return files.some((f) => !ignore.some((r) => r.test(f)));
  return true;
}

/** Whether `event` starts workflow `wf`. */
export function triggers(wf: Workflow, event: GitEvent): boolean {
  if (!(event.kind in wf.on)) return false;
  const filter = (wf.on[event.kind] ?? {}) as Record<string, unknown>;
  if (event.kind === "pull_request") return pathsMatch(filter, event.files);
  const hasBranches = "branches" in filter || "branches-ignore" in filter;
  const hasTags = "tags" in filter || "tags-ignore" in filter;
  if (event.tag !== undefined) {
    // GitHub does not evaluate path filters for tag pushes.
    if (hasTags) return refMatches(filter, "tags", event.tag);
    return !hasBranches;
  }
  if (hasBranches ? !refMatches(filter, "branches", event.branch) : hasTags) return false;
  return pathsMatch(filter, event.files);
}

export function runnerOs(wf: Workflow): string[] {
  return Object.values(wf.jobs).flatMap((j) => asList(j["runs-on"]));
}

export function cancelsOlderRunOnSameBranch(wf: Workflow): boolean {
  const c = wf.concurrency;
  if (!c || typeof c === "string") return false;
  const group = c.group ?? "";
  return c["cancel-in-progress"] === true && /github\.(head_ref|ref)\b/.test(group) && /github\.workflow\b/.test(group);
}

/** Skip-CI markers GitHub honours in commit messages. */
export const SKIP_CI_MARKER = /\[(?:skip|no) ?(?:ci|actions)\]|\[(?:ci|actions) skip\]|skip-checks: ?true/i;
