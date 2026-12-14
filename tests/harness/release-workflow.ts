/**
 * Reads `.github/workflows/build-windows.yml` (and, since session 31, `build-macos.yml`) for the
 * US-044 and US-046 repo tests: which steps run for a given event, run input and updater-key
 * state, evaluated from the workflow's own `if:` lines.
 *
 * Only the expression forms the workflow uses are understood; any other `if:` throws, so a new
 * condition cannot slip past the tests unread.
 */
import { readFileSync } from "node:fs";
import { parse } from "yaml";

export interface Step {
  id?: string;
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  shell?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}

export interface Job {
  name?: string;
  "runs-on"?: string;
  needs?: string | string[];
  if?: string;
  permissions?: Record<string, string>;
  env?: Record<string, string>;
  steps: Step[];
}

export interface ReleaseWorkflow {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  env?: Record<string, string>;
  jobs: Record<string, Job>;
}

export const WORKFLOW_PATH = ".github/workflows/build-windows.yml";
/** Session 31: the macOS workflow, which also signs its update archive (US-046-AC7). */
export const MAC_WORKFLOW_PATH = ".github/workflows/build-macos.yml";

export function readReleaseWorkflow(text = readFileSync(WORKFLOW_PATH, "utf8")): ReleaseWorkflow {
  const raw = parse(text) as Record<string, unknown>;
  return { ...(raw as object), on: (raw.on ?? raw.true) as Record<string, unknown> } as ReleaseWorkflow;
}

/** The situation a run happens in. */
export interface RunContext {
  /** `github.ref`, for example `refs/tags/v1.2.3` or `refs/heads/main` (manual run). */
  ref: string;
  /** Whether the `TAURI_SIGNING_PRIVATE_KEY` secret exists. */
  keyPresent: boolean;
  /** Session 31: the macOS workflow's `inputs.tag` (a manual run's release tag; default empty). */
  tag?: string;
}

/** The value of `${{ <expr> }}` placed in an `env:` entry, for the forms the workflow uses. */
function evalValue(expr: string, ctx: RunContext): string {
  const e = expr.trim();
  if (/^secrets\.TAURI_SIGNING_PRIVATE_KEY\s*!=\s*''$/.test(e)) return String(ctx.keyPresent);
  if (e === "github.ref") return ctx.ref;
  throw new Error(`unknown expression: ${e}`);
}

/** Evaluate one `if:` of the workflow. Throws for a form it does not know. */
export function evalIf(condition: string | undefined, ctx: RunContext, outputs: Record<string, string>): boolean {
  if (condition === undefined) return true;
  const c = condition.replace(/^\$\{\{\s*|\s*\}\}$/g, "").trim();
  const tag = /^startsWith\(github\.ref,\s*'([^']*)'\)$/.exec(c);
  if (tag) return ctx.ref.startsWith(tag[1]);
  const input = /^inputs\.tag\s*(==|!=)\s*''$/.exec(c);
  if (input) return input[1] === "==" ? (ctx.tag ?? "") === "" : (ctx.tag ?? "") !== "";
  const cmp = /^steps\.(\w+)\.outputs\.(\w+)\s*(==|!=)\s*'([^']*)'$/.exec(c);
  if (cmp) {
    const value = outputs[`${cmp[1]}.${cmp[2]}`] ?? "";
    return cmp[3] === "==" ? value === cmp[4] : value !== cmp[4];
  }
  throw new Error(`unknown if: ${condition}`);
}

/**
 * The steps of `job` that run in `ctx`, in order. A step with an id that writes
 * `present=$KEY_PRESENT` to `$GITHUB_OUTPUT` sets that output from its `env` (the only output the
 * workflow uses).
 */
export function stepsThatRun(job: Job, ctx: RunContext): Step[] {
  const outputs: Record<string, string> = {};
  const ran: Step[] = [];
  for (const step of job.steps) {
    if (!evalIf(step.if, ctx, outputs)) continue;
    ran.push(step);
    if (step.id && step.run) {
      const write = /echo "(\w+)=\$(\w+)" >> "\$GITHUB_OUTPUT"/.exec(step.run);
      if (write) {
        const source = step.env?.[write[2]];
        if (source === undefined) throw new Error(`step ${step.id}: ${write[2]} is not in its env`);
        const inner = /^\$\{\{(.*)\}\}$/.exec(source.trim());
        outputs[`${step.id}.${write[1]}`] = inner ? evalValue(inner[1], ctx) : source;
      }
    }
  }
  return ran;
}

/** Whether `job` runs at all in `ctx` (its own `if:`). */
export function jobRuns(job: Job, ctx: RunContext): boolean {
  return evalIf(job.if, ctx, {});
}

/** The two signing secrets the Windows and macOS workflows may read (PRD 8.6, US-046-AC4). */
export const SIGNING_SECRETS = ["TAURI_SIGNING_PRIVATE_KEY", "TAURI_SIGNING_PRIVATE_KEY_PASSWORD"] as const;

/**
 * Places where `wf` could expose a signing secret, as "job/step: reason". A secret may appear only
 * as the whole value of an `env:` entry of the same name (the signed build), or in the
 * key-presence expression `secrets.TAURI_SIGNING_PRIVATE_KEY != ''`; never in a `run:` script,
 * a `with:` input, a job or workflow `env:`, or an `if:`. No step may turn on shell tracing.
 */
export function secretLeaks(wf: ReleaseWorkflow): string[] {
  const out: string[] = [];
  const mentions = (text: unknown) => /secrets\.|TAURI_SIGNING_PRIVATE_KEY/.test(JSON.stringify(text ?? ""));
  if (mentions(wf.env)) out.push("workflow env");
  for (const [jobName, job] of Object.entries(wf.jobs)) {
    if (mentions(job.env)) out.push(`${jobName}: job env`);
    if (mentions(job.if)) out.push(`${jobName}: job if`);
    job.steps.forEach((step, i) => {
      const where = `${jobName}/${step.id ?? step.name ?? i}`;
      if (mentions(step.run)) out.push(`${where}: run`);
      if (/set -x|set -o xtrace|ACTIONS_STEP_DEBUG/.test(step.run ?? "")) out.push(`${where}: tracing`);
      if (mentions(step.with)) out.push(`${where}: with`);
      if (mentions(step.if)) out.push(`${where}: if`);
      for (const [name, value] of Object.entries(step.env ?? {})) {
        if (!mentions(value)) continue;
        const exact = SIGNING_SECRETS.some((s) => name === s && value.trim() === `\${{ secrets.${s} }}`);
        const presence = /^\$\{\{\s*secrets\.TAURI_SIGNING_PRIVATE_KEY\s*!=\s*''\s*\}\}$/.test(value.trim());
        if (!exact && !presence) out.push(`${where}: env ${name}`);
      }
    });
  }
  return out;
}
