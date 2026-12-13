// Session 28: US-056-AC3 and US-053-AC4. The card's port and name rules (`src/settings/cards/tablets/
// rules.ts`) are the rules the native side enforces (`src-tauri/core/src/remote/rules.rs`, session
// 26), which TypeScript cannot import: the constants are read from that file and compared, and the
// same table of names and ports is checked against both rule texts.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { REMOTE_RULES, parseName, parsePort, validName, validPort } from "../../src/settings/cards/tablets/rules";

const RUST = readFileSync("src-tauri/core/src/remote/rules.rs", "utf8");
const rustConst = (name: string) => {
  const m = RUST.match(new RegExp(`pub const ${name}: [^=]+= ([^;]+);`));
  if (!m) throw new Error(`${name} not found in rules.rs`);
  return m[1].trim();
};

describe("the card's remote rules are the native rules", () => {
  test("US-056-AC3: the name length limit and the default name equal presenter_core::remote::rules", () => {
    expect(Number(rustConst("NAME_MAX_LEN"))).toBe(REMOTE_RULES.nameMaxLength);
    expect(rustConst("DEFAULT_NAME")).toBe(JSON.stringify(REMOTE_RULES.defaultName));
    // The native character rule: lowercase ASCII letters, ASCII digits and '-', not at either end.
    expect(RUST).toContain("c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'");
    expect(RUST).toContain("!name.starts_with('-') && !name.ends_with('-')");
  });

  test("US-053-AC4: the port range and the default port equal presenter_core::remote::rules", () => {
    expect(Number(rustConst("PORT_MIN"))).toBe(REMOTE_RULES.portMin);
    expect(Number(rustConst("DEFAULT_PORT"))).toBe(REMOTE_RULES.defaultPort);
    // The native upper bound is u16::MAX.
    expect(RUST).toContain("u16::MAX");
    expect(REMOTE_RULES.portMax).toBe(65535);
  });

  test("US-056-AC3: the name rule on a table of names (the native rule, written out)", () => {
    const native = (n: string) => n.length >= 1 && n.length <= 32 && [...n].every((c) => /^[a-z0-9-]$/.test(c)) && !n.startsWith("-") && !n.endsWith("-");
    const names = ["", "a", "-", "-a", "a-", "a-b", "My Laptop", "revamp", "Revamp", "a".repeat(32), "a".repeat(33), "hall_1", "é", "１", "x́", "0-0"];
    for (const n of names) {
      expect(validName(n), n).toBe(native(n));
      expect(parseName(n), n).toBe(native(n) ? n : null);
    }
  });

  test("US-053-AC4: the port rule on a table of entries", () => {
    const cases: [string, number | null][] = [["", null], ["80", null], ["1023", null], ["1024", 1024], ["8317", 8317], ["65535", 65535], ["65536", null], ["70000", null], ["abc", null], ["8317.0", null], ["-1", null], ["1e4", null], [" 9000", null], ["0x2000", null]];
    for (const [draft, want] of cases) expect(parsePort(draft), draft).toBe(want);
    expect(validPort(8317.5)).toBe(false);
    expect(validPort("8317")).toBe(false);
  });
});
