/**
 * US-014-AC4: the host and audience pages of the production bundle run under a content security
 * policy that forbids inline script and remote script. Each page tries both; both are blocked,
 * reported as violations, and the sentinel stays unset.
 */
import { test, expect } from "../harness/fixtures";

const REMOTE = "https://scripts.example.test/attack.js";

for (const path of ["/", "/audience.html"]) {
  test(`US-014-AC4: ${path} blocks an inline script and a remote script`, async ({ page }) => {
    await page.goto(path);
    await page.locator("#root > *").first().waitFor();
    const result = await page.evaluate(async (remote) => {
      const w = window as unknown as { __cspSentinel?: string };
      const violations: { directive: string; blocked: string }[] = [];
      document.addEventListener("securitypolicyviolation", (e) => violations.push({ directive: e.effectiveDirective, blocked: e.blockedURI }));
      const inline = document.createElement("script");
      inline.textContent = "window.__cspSentinel = 'inline ran';";
      document.head.appendChild(inline);
      const outside = document.createElement("script");
      outside.src = remote;
      const loaded = new Promise<string>((resolve) => {
        outside.onload = () => resolve("loaded");
        outside.onerror = () => resolve("error");
      });
      document.head.appendChild(outside);
      const remoteResult = await loaded;
      await new Promise((r) => setTimeout(r, 200));
      return { sentinel: w.__cspSentinel ?? null, remoteResult, violations };
    }, REMOTE);
    expect(result.sentinel).toBeNull();
    expect(result.remoteResult).toBe("error");
    const directives = result.violations.map((v) => `${v.directive} ${v.blocked}`);
    expect(directives).toContain("script-src-elem inline");
    expect(directives).toContain(`script-src-elem ${REMOTE}`);
  });
}

test("US-014-AC4: the host page still runs its own bundled script under the policy", async ({ page, consoleErrors }) => {
  await page.goto("/");
  await expect(page.locator('[data-view="home"]')).toBeVisible();
  expect(consoleErrors.filter((e) => /Content Security Policy|Refused to/i.test(e))).toEqual([]);
});
