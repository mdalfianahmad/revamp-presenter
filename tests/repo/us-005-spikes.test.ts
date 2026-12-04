import { describe, expect, test } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { conflictProblems, decisionLines, manualScriptProblems, parseSpikes } from "../harness/spikes";

const read = (p: string) => readFileSync(p, "utf8");
const spikes = () => parseSpikes(existsSync("SPIKES.md") ? read("SPIKES.md") : "");
const entry = (id: string) => {
  const e = spikes().find((s) => s.id === id);
  if (!e) throw new Error(`SPIKES.md has no entry for spike (${id})`);
  return e;
};

// US-005-AC1 / AC2 checkers. Pure over the SPIKES.md text (and, for AC2, a file reader), so the
// "goes red" tests can run them on broken in-memory copies. Kept here because the brief for the
// session that added them scoped it to this file.

const SPIKE_IDS = ["a", "b", "c", "d", "e", "f"];
const FORMAT_JSON_URL = "https://www.revamp.sg/doa-before-studying?format=json";
const FIXTURE_DIR = "tests/fixtures/revamp/";

/** Raw text of one "## Spike (x)" entry, up to the next "## " heading. */
function spikeEntryText(md: string, id: string): string {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`## Spike (${id})`));
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start, end < 0 ? undefined : end).join("\n");
}

/** Spike ids in heading order (duplicates kept). */
const spikeIds = (md: string) => [...md.matchAll(/^## Spike \(([a-z])\)/gm)].map((m) => m[1]);

/** "**Field:** value" fields before the first "###", each with its continuation lines. */
function entryFields(entry: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let cur: string | undefined;
  for (const line of entry.split("\n").slice(1)) {
    if (line.startsWith("### ")) break;
    const f = /^\*\*([^*]+):\*\*(.*)$/.exec(line);
    if (f) {
      cur = f[1].trim();
      fields[cur] = f[2];
    } else if (cur) fields[cur] += `\n${line}`;
  }
  return fields;
}

/** US-005-AC1: one entry per spike (a) to (f); each states what was tried, the result, the decision, what remains [manual]. */
function entryFieldProblems(md: string): string[] {
  const ids = spikeIds(md);
  const problems: string[] = [];
  if (ids.join() !== SPIKE_IDS.join()) problems.push(`entries are (${ids.join(", ")}), expected (${SPIKE_IDS.join(", ")})`);
  for (const id of SPIKE_IDS) {
    if (!ids.includes(id)) continue;
    const fields = entryFields(spikeEntryText(md, id));
    const has = (name: string) => (fields[name] ?? "").trim() !== "";
    for (const name of ["What was tried", "Result"]) if (!has(name)) problems.push(`(${id}) has no "${name}"`);
    if (id === "b") {
      if (!has("Decision") && !(has("Chosen mechanism") && has("Fallback")))
        problems.push('(b) has no "Decision" (or "Chosen mechanism" and "Fallback")');
    } else if (!has("Decision")) problems.push(`(${id}) has no "Decision"`);
    if (!has("Remains [manual]")) problems.push(`(${id}) has no "Remains [manual]"`);
  }
  return problems;
}

/** Remove one field line from one entry (for the "goes red" tests). */
function blankField(md: string, id: string, field: string): string {
  const entry = spikeEntryText(md, id);
  const kept = entry.split("\n").filter((l) => !l.startsWith(`**${field}:**`));
  return md.replace(entry, kept.join("\n"));
}

/** Fixture paths named in backticks, with the sha256 recorded right after each, if any. */
function fixturesNamed(entry: string): { path: string; sha256?: string }[] {
  return [...entry.matchAll(/`(tests\/fixtures\/[^`\s]+\.[a-z]+)`(?:\s*\(sha256 `([0-9a-f]{64})`\))?/g)].map((m) => ({
    path: m[1],
    sha256: m[2],
  }));
}

const fixtureOnDisk = (p: string): Buffer | undefined => (existsSync(p) ? readFileSync(p) : undefined);

/** US-005-AC2: spike (a) states status and content type of the ?format=json fetch and its fixtures exist; or says the site was unreachable and names the [manual] capture step. */
function spikeAProblems(md: string, fixture: (path: string) => Buffer | undefined): string[] {
  const entry = spikeEntryText(md, "a");
  if (entry === "") return ["SPIKES.md has no entry for spike (a)"];
  const fields = entryFields(entry);
  const tried = `${fields["What was tried"] ?? ""}\n${fields["Result"] ?? ""}`;
  const problems: string[] = [];
  if (!tried.includes(FORMAT_JSON_URL)) problems.push(`(a) does not name ${FORMAT_JSON_URL}`);

  if (/could not (?:be )?reach|cannot reach|can't reach|unreachable|not reachable/i.test(tried)) {
    const manual = fields["Remains [manual]"] ?? "";
    if (!(/fixture/i.test(manual) && /\b(capture|save|fetch)/i.test(manual)))
      problems.push("(a) says the site could not be reached but names no [manual] step to capture the fixtures");
    return problems;
  }

  // The clause of the result about the JSON response: the first sentence that mentions JSON.
  const jsonClause = (fields["Result"] ?? "").split(/\.\s/).find((s) => /\bJSON\b/.test(s)) ?? "";
  const status = /\bHTTP\s*(?:status\s*)?([1-5]\d\d)\b/.exec(jsonClause)?.[1];
  const type = /content[- ]type:?\s*`?([a-z]+\/[\w.+-]+)/i.exec(jsonClause)?.[1];
  if (!status) problems.push("(a) does not state the HTTP status of the ?format=json fetch");
  if (!type) problems.push("(a) does not state the content type of the ?format=json fetch");

  const named = fixturesNamed(entry);
  if (!named.some((f) => f.path.endsWith(".html"))) problems.push("(a) names no HTML fixture");
  const jsonAvailable = status?.startsWith("2") && /json/i.test(type ?? "");
  if (jsonAvailable && !named.some((f) => f.path.endsWith(".json"))) problems.push("(a) the JSON response was available but names no JSON fixture");
  for (const f of named) {
    if (!f.path.startsWith(FIXTURE_DIR)) {
      problems.push(`(a) fixture ${f.path} is not under ${FIXTURE_DIR}`);
      continue;
    }
    const body = fixture(f.path);
    if (body === undefined) problems.push(`(a) fixture ${f.path} does not exist`);
    else if (body.length === 0) problems.push(`(a) fixture ${f.path} is empty`);
    else if (f.sha256 && createHash("sha256").update(body).digest("hex") !== f.sha256)
      problems.push(`(a) fixture ${f.path} does not match its recorded sha256`);
  }
  return problems;
}

describe("SPIKES.md", () => {
  test("US-005-AC1: SPIKES.md has exactly one entry per spike (a) to (f), each with what was tried, the result, the decision and what remains [manual]", () => {
    expect(entryFieldProblems(read("SPIKES.md"))).toEqual([]);
  });

  test("US-005-AC1: the entry check goes red for a missing entry, a duplicate entry, or a missing or empty field", () => {
    const real = read("SPIKES.md");
    expect(entryFieldProblems(real.replace("## Spike (e):", "## Not a spike (e):"))).toEqual([
      "entries are (a, b, c, d, f), expected (a, b, c, d, e, f)",
    ]);
    expect(entryFieldProblems(`${real}\n## Spike (c): again\n`)[0]).toBe("entries are (a, b, c, d, e, f, c), expected (a, b, c, d, e, f)");
    for (const [field, id] of [["What was tried", "d"], ["Result", "c"], ["Decision", "e"], ["Remains [manual]", "a"]] as const) {
      const broken = blankField(real, id, field);
      expect(entryFieldProblems(broken), `${field} removed from (${id})`).toContain(`(${id}) has no "${field}"`);
    }
    // Spike (b) may state its decision as "Chosen mechanism" plus "Fallback"; both are needed.
    expect(entryFieldProblems(blankField(real, "b", "Fallback"))).toEqual(['(b) has no "Decision" (or "Chosen mechanism" and "Fallback")']);
    expect(entryFieldProblems(blankField(real, "b", "Chosen mechanism"))).toEqual(['(b) has no "Decision" (or "Chosen mechanism" and "Fallback")']);
    // That alternative is for (b) only.
    const dNoDecision = blankField(real, "d", "Decision").replace(
      "## Spike (d): fullscreen on a chosen monitor\n",
      "## Spike (d): fullscreen on a chosen monitor\n**Chosen mechanism:** x\n**Fallback:** y\n",
    );
    expect(entryFieldProblems(dNoDecision)).toEqual(['(d) has no "Decision"']);
    // A field whose value is on the following lines (spike (f) "Result") still counts.
    expect(entryFieldProblems("## Spike (a): x\n**What was tried:** t\n**Result:**\n- r\n**Decision:** d\n**Remains [manual]:** m\n")).toEqual([
      "entries are (a), expected (a, b, c, d, e, f)",
    ]);
  });

  test("US-005-AC2: spike (a) records the HTTP status and content type of the ?format=json fetch, and every fixture it names exists, is non-empty and matches", () => {
    expect(spikeAProblems(read("SPIKES.md"), fixtureOnDisk)).toEqual([]);
    // The fixtures are the responses themselves: the JSON one parses and has the page body, the HTML one is a page.
    const named = fixturesNamed(spikeEntryText(read("SPIKES.md"), "a"));
    const json = named.find((f) => f.path.endsWith(".json"))!;
    const html = named.find((f) => f.path.endsWith(".html"))!;
    expect(typeof JSON.parse(read(json.path)).mainContent).toBe("string");
    expect(read(html.path)).toMatch(/<html[\s>]/i);
  });

  test("US-005-AC2: the spike (a) check goes red for a missing status, a missing content type, or a named fixture that is missing, empty or changed", () => {
    const real = read("SPIKES.md");
    const a = spikeEntryText(real, "a");
    const withA = (text: string) => real.replace(a, text);
    expect(spikeAProblems(withA(a.replace("JSON: HTTP 200, ", "JSON: ")), fixtureOnDisk)).toEqual([
      "(a) does not state the HTTP status of the ?format=json fetch",
    ]);
    expect(spikeAProblems(withA(a.replace("`content-type: application/json;charset=utf-8`, ", "")), fixtureOnDisk)).toEqual([
      "(a) does not state the content type of the ?format=json fetch",
    ]);
    expect(spikeAProblems(withA(a.replaceAll("?format=json", "?format=xml")), fixtureOnDisk)).toContain(
      "(a) does not name https://www.revamp.sg/doa-before-studying?format=json",
    );
    const gone = "tests/fixtures/revamp/doa-before-studying.format-json.json";
    expect(spikeAProblems(real, (p) => (p === gone ? undefined : fixtureOnDisk(p)))).toEqual([`(a) fixture ${gone} does not exist`]);
    expect(spikeAProblems(real, (p) => (p === gone ? Buffer.alloc(0) : fixtureOnDisk(p)))).toEqual([`(a) fixture ${gone} is empty`]);
    expect(spikeAProblems(real, (p) => (p === gone ? Buffer.from("{}") : fixtureOnDisk(p)))).toEqual([
      `(a) fixture ${gone} does not match its recorded sha256`,
    ]);
    expect(spikeAProblems(withA(a.replace("tests/fixtures/revamp/doa-before-studying.html", "tests/fixtures/revamp/nope.html")), fixtureOnDisk)).toContain(
      "(a) fixture tests/fixtures/revamp/nope.html does not exist",
    );
    expect(spikeAProblems(withA(a.replace("tests/fixtures/revamp/doa-before-studying.html", "tests/fixtures/elsewhere/page.html")), fixtureOnDisk)).toContain(
      "(a) fixture tests/fixtures/elsewhere/page.html is not under tests/fixtures/revamp/",
    );
    expect(spikeAProblems(withA(a.replace(/`tests\/fixtures\/revamp\/doa-before-studying\.html`[^)]*\)/, "")), fixtureOnDisk)).toContain(
      "(a) names no HTML fixture",
    );
    expect(spikeAProblems(withA(a.replace(/`tests\/fixtures\/revamp\/doa-before-studying\.format-json\.json`[^)]*\)/, "")), fixtureOnDisk)).toContain(
      "(a) the JSON response was available but names no JSON fixture",
    );
    expect(spikeAProblems(real.replace("## Spike (a):", "## Spike (z):"), fixtureOnDisk)).toEqual(["SPIKES.md has no entry for spike (a)"]);
  });

  test("US-005-AC2: an unreachable site passes only if the entry says so and names the [manual] fixture capture step", () => {
    const head = "## Spike (a): x\n**What was tried:** `GET https://www.revamp.sg/doa-before-studying?format=json` with curl.\n";
    const result = "**Result:** The session's network could not reach the site (connection refused by the proxy).\n**Decision:** d\n";
    expect(spikeAProblems(`${head}${result}**Remains [manual]:** Alfian captures the fixtures: run \`sh spikes/a-revamp-fetch/fetch.sh\` and save the JSON and HTML bodies under \`tests/fixtures/revamp/\`.\n`, () => undefined)).toEqual([]);
    expect(spikeAProblems(`${head}${result}**Remains [manual]:** Nothing.\n`, () => undefined)).toEqual([
      "(a) says the site could not be reached but names no [manual] step to capture the fixtures",
    ]);
  });

  test("US-005-AC3: spike (b) names the chosen mechanism, one fallback, and the framework feature flags it needs", () => {
    const b = entry("b");
    expect(b.fields["Chosen mechanism"] ?? "").not.toBe("");
    expect(b.fields["Fallback"] ?? "").not.toBe("");
    expect(b.fields["Chosen mechanism"]).not.toEqual(b.fields["Fallback"]);
    const flags = [...(b.fields["Feature flags"] ?? "").matchAll(/`tauri\/([\w-]+)`/g)].map((m) => m[1]);
    expect(flags.length).toBeGreaterThan(0);
    // The flags named are the ones the spike actually compiled with.
    const cargo = read("spikes/b-sunnah-surface/Cargo.toml");
    const tauriLine = cargo.split("\n").find((l) => l.startsWith("tauri ="))!;
    for (const f of flags) expect(tauriLine).toContain(`"${f}"`);
  });

  test("US-005-AC4: spikes (c), (d) and (f) each end with a numbered manual test script of 10 steps or fewer for macOS and for Windows", () => {
    for (const id of ["c", "d", "f"]) expect(manualScriptProblems(entry(id))).toEqual([]);
  });

  test("US-005-AC4: the script check goes red for a missing, long or misnumbered script", () => {
    const md = (body: string) => parseSpikes(`## Spike (c): x\n**Result:** r\n${body}`)[0];
    const steps = (n: number) => Array.from({ length: n }, (_, i) => `${i + 1}. step`).join("\n");
    expect(manualScriptProblems(md(`### Manual test script, macOS\n${steps(3)}`))).not.toEqual([]);
    expect(manualScriptProblems(md(`### Manual test script, macOS\n${steps(11)}\n### Manual test script, Windows\n${steps(2)}`))).toEqual([
      "(c) Manual test script, macOS: 11 steps, more than 10",
    ]);
    expect(manualScriptProblems(md(`### Manual test script, macOS\n1. a\n3. b\n### Manual test script, Windows\n${steps(2)}`))).toEqual([
      "(c) Manual test script, macOS: steps not numbered 1..n",
    ]);
    expect(manualScriptProblems(md(`### Manual test script, macOS\n${steps(2)}\n### Manual test script, Windows\n${steps(2)}\n### Notes\n`))).not.toEqual([]);
  });

  test("US-005-AC5: every spike entry (a) to (f) has a Conflicts with brief line, and every conflict is in NOTES.md Decisions for Alfian", () => {
    expect(spikes().map((s) => s.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(conflictProblems(spikes(), decisionLines(read("NOTES.md")))).toEqual([]);
  });

  test("US-005-AC5: the conflict check goes red for an unrecorded conflict or a missing line", () => {
    const e = parseSpikes("## Spike (a): x\n**Conflicts with brief:** yes, changed the fetch\n## Spike (b): y\n**Result:** r\n");
    expect(conflictProblems(e, [])).toEqual([
      '(a) conflict is not in NOTES.md "Decisions for Alfian" as "S1 · Spike (a)"',
      '(b) has no "Conflicts with brief" line',
    ]);
    expect(conflictProblems(e.slice(0, 1), ["- S1 · Spike (a) · chose the brief's option"])).toEqual([]);
  });
});
