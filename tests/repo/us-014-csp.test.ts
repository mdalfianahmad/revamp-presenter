import { describe, expect, test } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";

const read = (p: string) => readFileSync(p, "utf8");

function metaPolicy(file: string): string | null {
  const m = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/i.exec(read(file));
  return m ? m[1] : null;
}

function directives(policy: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of policy.split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) out[name] = values;
  }
  return out;
}

const tauriPolicy = () => (JSON.parse(read("src-tauri/tauri.conf.json")) as { app: { security: { csp: unknown } } }).app.security.csp;

describe("US-014-AC4: one content security policy for the host and audience pages", () => {
  test("US-014-AC4: index.html, audience.html and tauri.conf.json carry the same policy", () => {
    const host = metaPolicy("index.html");
    expect(host).not.toBeNull();
    expect(metaPolicy("audience.html")).toBe(host);
    expect(tauriPolicy()).toBe(host);
  });

  test("US-014-AC4: scripts come only from the app itself: no inline script, no eval, no remote host", () => {
    const d = directives(metaPolicy("index.html")!);
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'none'"]);
    for (const name of ["script-src", "script-src-elem"]) {
      const values = d[name] ?? d["script-src"];
      expect(values).toContain("'self'");
      for (const v of values) {
        expect(v === "'self'" || /^'sha256-[A-Za-z0-9+/=]+'$/.test(v), `${name} ${v}`).toBe(true);
      }
    }
  });

  test("US-014-AC4: the one hash allowed is the development-only React refresh preamble of the installed plugin", () => {
    const d = directives(metaPolicy("index.html")!);
    const hashes = d["script-src"].filter((v) => v.startsWith("'sha256-"));
    const preamble = react.preambleCode.replace("__BASE__", "/");
    const expected = `'sha256-${createHash("sha256").update(preamble).digest("base64")}'`;
    expect(hashes).toEqual([expected]);
  });
});
