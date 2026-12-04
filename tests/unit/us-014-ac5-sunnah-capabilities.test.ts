// US-014-AC5: the Sunnah surface gets no app API. The real check (a page in the surface tries app
// commands and is refused) is `src-tauri/tests/us_037_sunnah_surface.rs`; this test pins the
// configuration that refusal rests on, so a later edit cannot quietly grant the surface access.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const DIR = join(__dirname, "../../src-tauri/capabilities");
const SUNNAH_LABELS = ["sunnah", "sunnah-fallback"];
const SUNNAH_RS = readFileSync(join(__dirname, "../../src-tauri/src/sunnah.rs"), "utf8");

interface Capability {
  identifier: string;
  windows?: string[];
  webviews?: string[];
  remote?: unknown;
  permissions: Array<string | { identifier: string }>;
}

const capabilities: Array<[string, Capability]> = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => [f, JSON.parse(readFileSync(join(DIR, f), "utf8")) as Capability]);

const permissionIds = (c: Capability) => c.permissions.map((p) => (typeof p === "string" ? p : p.identifier));

describe("US-014-AC5 the Sunnah surface has no capability", () => {
  test("US-014-AC5: the labels the surface is created with are the ones checked here", () => {
    expect(SUNNAH_RS).toContain(`pub const SUNNAH_LABEL: &str = "${SUNNAH_LABELS[0]}";`);
    expect(SUNNAH_RS).toContain(`pub const SUNNAH_FALLBACK_LABEL: &str = "${SUNNAH_LABELS[1]}";`);
  });

  test("US-014-AC5: no capability names the surface's window or webview", () => {
    expect(capabilities.length).toBeGreaterThan(0);
    for (const [file, c] of capabilities) {
      const targets = [...(c.windows ?? []), ...(c.webviews ?? [])];
      for (const label of SUNNAH_LABELS) expect(targets, `${file} names ${label}`).not.toContain(label);
      expect(targets.some((t) => t.includes("*")), `${file} uses a wildcard target`).toBe(false);
    }
  });

  test("US-014-AC5: no capability grants anything to a remote origin, so a remote page in the host window gets nothing", () => {
    for (const [file, c] of capabilities) expect(c.remote, `${file} has a remote section`).toBeUndefined();
  });

  test("US-014-AC5: the Sunnah commands are granted to the host only, and each refuses any page but the host page", () => {
    for (const [file, c] of capabilities) {
      const sunnah = permissionIds(c).filter((p) => p.includes("sunnah"));
      if (c.identifier === "host") expect(sunnah.sort()).toEqual(["allow-sunnah-close", "allow-sunnah-open", "allow-sunnah-set-bounds", "allow-sunnah-set-script", "allow-sunnah-set-visible"]);
      else expect(sunnah, `${file} grants Sunnah commands`).toEqual([]);
    }
    const commands = [...SUNNAH_RS.matchAll(/#\[tauri::command\]\s*pub async fn (\w+)<R: Runtime>\(\s*webview: Webview<R>/g)].map((m) => m[1]);
    expect(commands.sort()).toEqual(["sunnah_close", "sunnah_open", "sunnah_set_bounds", "sunnah_set_script", "sunnah_set_visible"]);
    expect(SUNNAH_RS).toMatch(/fn host_page<R: Runtime>\(caller: &Webview<R>\)[^{]*\{\s*if caller\.label\(\) != HOST_LABEL/);
  });
});
