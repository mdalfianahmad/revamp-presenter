// Session 28: US-055-AC1. docs/TABLETS.md, the volunteer's guide: the steps the criterion lists, one
// action per step each with what the person should see, and every port and REMOTE- code it names
// equal to the code (the default port in the rules module, the error catalogue, the card's labels).
import { describe, expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { ERROR_SENTENCES, userMessage, type ErrorCode } from "../../src/log/errors";
import { fillMessage } from "../../src/slides/strings";
import { REMOTE_RULES } from "../../src/settings/cards/tablets/rules";
import { TABLETS_CARD_STRINGS } from "../../src/settings/cards/tablets/strings";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { version } from "../../package.json";

const PATH = "docs/TABLETS.md";
const guide = () => readFileSync(PATH, "utf8");
/** Numbered steps: "1. action" lines, each with the lines under it up to the next step or heading. */
function steps(text: string): { action: string; body: string }[] {
  const out: { action: string; body: string }[] = [];
  for (const block of text.split(/\n(?=\d+\. |#)/)) {
    const m = block.match(/^(\d+)\. (.*)\n?([\s\S]*)$/);
    if (m) out.push({ action: m[2], body: m[3] });
  }
  return out;
}

describe("US-055-AC1: docs/TABLETS.md gives the steps for a volunteer, and its port and codes match the code", () => {
  test("US-055-AC1: the guide exists and covers every step the criterion names", () => {
    expect(existsSync(PATH)).toBe(true);
    const t = guide().toLowerCase();
    const topics: [string, RegExp][] = [
      ["turn tablet displays on", /turn (on )?tablet displays|tablet displays.*\bon\b/],
      ["scan the code", /scan the (qr )?code/],
      ["type the name address", /type the name address|type .*revamp\.local/],
      ["save it to the home screen", /add to home screen|home screen/],
      ["stay awake", /stay awake/],
      ["developer options (how to turn them on)", /build number/],
      ["tap once for full screen", /tap (the screen )?once/],
      ["a blocked network", /blocked network|network .*blocks/],
      ["the firewall question", /firewall/],
      ["a changed address", /address (has )?changed|changed address|new number address/],
      ["the grey mark", /grey (dot|mark)/],
    ];
    for (const [name, re] of topics) expect(re.test(t), name).toBe(true);
  });

  test("US-055-AC1: one action per step, and every step says what the person should see after it", () => {
    const all = steps(guide());
    expect(all.length).toBeGreaterThanOrEqual(15);
    for (const s of all) {
      expect(s.body, `step "${s.action}"`).toMatch(/You should see:/);
      // One action: a single sentence (no second sentence, no "and then").
      expect(s.action.replace(/\([^)]*\)/g, "").split(/(?<=[.!?])\s+(?=[A-Z])/).length, `step "${s.action}"`).toBe(1);
      expect(s.action.toLowerCase(), `step "${s.action}"`).not.toMatch(/\band then\b|\bthen\b,/);
    }
  });

  test("US-055-AC1: every port the guide names is the default port of the rules module", () => {
    const t = guide();
    const ports = [...t.matchAll(/:(\d{2,5})\//g), ...t.matchAll(/\bport (\d{2,5})\b/gi)].map((m) => Number(m[1]));
    expect(ports.length).toBeGreaterThan(2);
    for (const p of ports) expect(p).toBe(REMOTE_RULES.defaultPort);
    expect(t).toContain(`http://${REMOTE_RULES.defaultName}.local:${REMOTE_RULES.defaultPort}/`);
  });

  test("US-055-AC1: every REMOTE- code the guide names is in the catalogue, and the sentence it quotes is the one the app shows", () => {
    const t = guide();
    const codes = [...new Set([...t.matchAll(/REMOTE-[A-Z-]*[A-Z]/g)].map((m) => m[0]))];
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) {
      expect(Object.keys(ERROR_SENTENCES), code).toContain(code);
      const shown = fillMessage(userMessage(code as ErrorCode), { port: REMOTE_RULES.defaultPort });
      expect(t, code).toContain(shown);
    }
    // The card codes a volunteer can meet are all explained.
    for (const code of ["REMOTE-PORT", "REMOTE-NO-NETWORK", "REMOTE-NAME"]) expect(codes).toContain(code);
  });

  test("US-055-AC1: the labels the guide quotes are the app's own", () => {
    const t = guide();
    for (const label of [TABLETS_CARD_STRINGS.title, TABLETS_CARD_STRINGS.enabled, TABLETS_CARD_STRINGS.saveThisOne, PRESENTING_STRINGS.status.tabletsOnly, PRESENTING_STRINGS.send]) {
      expect(t, label).toContain(`"${label}"`);
    }
    expect(t).toContain(`"${fillMessage(TABLETS_CARD_STRINGS.connected.other, { n: 2 })}"`);
  });

  test("US-055-AC1: fixed example addresses only: no app version, no date words like today", () => {
    const t = guide();
    expect(t).not.toContain(version);
    expect(t.toLowerCase()).not.toMatch(/\btoday\b|\bcurrent version\b|\blatest version\b/);
    for (const m of t.matchAll(/\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/g)) expect(["192.168.1.10", "192.168.0.23"]).toContain(m[1]);
  });

  test("US-055-AC1: docs/SETUP.md points to the guide", () => {
    expect(readFileSync("docs/SETUP.md", "utf8")).toContain("docs/TABLETS.md");
  });
});
