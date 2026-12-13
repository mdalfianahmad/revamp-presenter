// Session 23. Alfian's report, 10 December 2026: "tried to use search in the sunnah tab, it didn't
// load any searches. the sunnah.com page opened fine". sunnah.com sits behind Cloudflare, whose
// "verifying you are not a bot" page runs in a frame from challenges.cloudflare.com; the surface's
// navigation filter is asked about frames too (wry 0.58.2, macOS `navigation_policy`), and that
// host was not in `sunnah.allowedHosts`, so the check could never finish. US-037-AC4 stands: the
// host is added to the config list, seed and existing files alike (US-002-AC5).
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { createMemoryBridge } from "../../src/platform/memory";
import { loadConfigStore } from "../../src/config/store";
import { migrate } from "../../src/config/migrate";
import { CONFIG_VERSION, seedConfig } from "../../src/config/seed";
import { createLogger } from "../../src/log/report";
import { isAllowedNavigation } from "../../src/sunnah/hosts";

const CHECK_HOST = "challenges.cloudflare.com";
const FRAME = "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile/if/ov2/av0/rcv/fixture/0x4AAAAAAADnPIDROrmt1Wwj/auto/fbE/new/normal/auto/";
const fixture = (name: string) => readFileSync(`tests/fixtures/config/${name}`, "utf8");
const FIXED = { now: () => new Date("2026-12-10T10:00:00.000Z") };

async function open(file: string) {
  const mem = createMemoryBridge(null, { files: { "config.json": file } });
  const store = await loadConfigStore(mem.host, createLogger(mem.host, FIXED));
  return { mem, store };
}

describe("Sunnah: the site's bot check may load its frame", () => {
  test("US-037-AC4: with the seeded hosts the check frame and sunnah.com search are allowed; other hosts stay blocked", () => {
    const hosts = seedConfig().sunnah.allowedHosts;
    expect(hosts).toEqual(["sunnah.com", CHECK_HOST]);
    expect(isAllowedNavigation(FRAME, hosts)).toBe(true);
    expect(isAllowedNavigation("https://sunnah.com/search?q=intention", hosts)).toBe(true);
    for (const url of ["https://cloudflare.com/", "https://www.cloudflare.com/learning/", "https://challenges.cloudflare.com.evil.test/", "https://www.google.com/recaptcha/api2/anchor", "https://www.facebook.com/plugins/like.php"]) {
      expect(isAllowedNavigation(url, hosts), url).toBe(false);
    }
  });

  test("US-002-AC5: a version 2 file gains the check host and keeps every other value", async () => {
    const raw = JSON.parse(fixture("v2-sunnah.json"));
    const { mem, store } = await open(fixture("v2-sunnah.json"));
    const c = store.getState().config;
    expect(c.configVersion).toBe(CONFIG_VERSION);
    expect(c.sunnah.allowedHosts).toEqual(["sunnah.com", CHECK_HOST]);
    expect(c.sunnah.hideSelectors).toEqual(raw.sunnah.hideSelectors);
    expect(c.sunnah.url).toBe(raw.sunnah.url);
    expect(c.idle.screen).toBe("btb");
    expect(JSON.parse(mem.files()["config.json"])).toEqual(c);
    expect(store.getState().notice).toBeNull();
  });

  test("US-002-AC5: hosts the owner added are kept in order and the check host is added once", () => {
    const c = migrate({ configVersion: 2, sunnah: { allowedHosts: ["sunnah.com", "example.org"] } }, 3) as { sunnah: { allowedHosts: string[] } };
    expect(c.sunnah.allowedHosts).toEqual(["sunnah.com", "example.org", CHECK_HOST]);
    const again = migrate({ configVersion: 2, sunnah: { allowedHosts: [CHECK_HOST, "sunnah.com"] } }, 3) as { sunnah: { allowedHosts: string[] } };
    expect(again.sunnah.allowedHosts).toEqual([CHECK_HOST, "sunnah.com"]);
  });

  test("US-002-AC5: a file with no usable host list is not given one by the step (defaults fill it later)", () => {
    expect(migrate({ configVersion: 2 }, 3)).toEqual({ configVersion: 3 });
    expect(migrate({ configVersion: 2, sunnah: { allowedHosts: "sunnah.com" } }, 3)).toEqual({ configVersion: 3, sunnah: { allowedHosts: "sunnah.com" } });
  });

  test("US-002-AC5: a version 1 file passes both steps", async () => {
    const { store } = await open(fixture("v1.json"));
    const c = store.getState().config;
    expect(c.configVersion).toBe(CONFIG_VERSION);
    expect(c.quran.bookmark).toEqual({ surah: 18, ayah: 10 });
    expect(c.sunnah.allowedHosts).toContain(CHECK_HOST);
  });
});
