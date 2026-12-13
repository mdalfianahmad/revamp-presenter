/**
 * The `remote` config rules (PRD "Shared contracts", Tablet displays): the one TypeScript home of
 * the port range, the default port, the name rule and the default name. The native side checks
 * the same rules in `presenter_core::remote::rules` (`src-tauri/core/src/remote/rules.rs`), which
 * TypeScript cannot import; `tests/repo/us-056-rules.test.ts` checks the two agree.
 */
export const REMOTE_RULES = {
  portMin: 1024,
  portMax: 65535,
  defaultPort: 8317,
  nameMaxLength: 32,
  defaultName: "revamp",
} as const;

/** The `remote` keys of a fresh config: tablet displays off. */
export function defaultRemote(): { enabled: boolean; port: number; name: string } {
  return { enabled: false, port: REMOTE_RULES.defaultPort, name: REMOTE_RULES.defaultName };
}

const DIGITS = /^[0-9]{1,5}$/;

/** The port a draft stands for (a whole number 1024 to 65535 written in digits), or null. */
export function parsePort(draft: string): number | null {
  if (!DIGITS.test(draft)) return null;
  const n = Number(draft);
  return validPort(n) ? n : null;
}

export function validPort(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= REMOTE_RULES.portMin && n <= REMOTE_RULES.portMax;
}

const isNameChar = (ch: string) => (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "-";

/** 1 to 32 lowercase letters, digits or hyphens, not starting or ending with a hyphen. */
export function validName(name: unknown): name is string {
  if (typeof name !== "string") return false;
  if (name.length < 1 || name.length > REMOTE_RULES.nameMaxLength) return false;
  if (name.startsWith("-") || name.endsWith("-")) return false;
  return [...name].every(isNameChar);
}

/** The name a draft stands for, or null. The draft is taken exactly as typed (no case change, no trim). */
export function parseName(draft: string): string | null {
  return validName(draft) ? draft : null;
}
