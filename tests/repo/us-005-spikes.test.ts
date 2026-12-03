import { describe, expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { conflictProblems, decisionLines, manualScriptProblems, parseSpikes } from "../harness/spikes";

const read = (p: string) => readFileSync(p, "utf8");
const spikes = () => parseSpikes(existsSync("SPIKES.md") ? read("SPIKES.md") : "");
const entry = (id: string) => {
  const e = spikes().find((s) => s.id === id);
  if (!e) throw new Error(`SPIKES.md has no entry for spike (${id})`);
  return e;
};

describe("SPIKES.md", () => {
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
