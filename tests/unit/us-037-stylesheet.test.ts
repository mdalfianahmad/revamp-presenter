// @vitest-environment jsdom
// US-037-AC2: the stylesheet injected into the Sunnah surface is built from `sunnah.hideSelectors`
// by one pure function (`src/sunnah/stylesheet.ts`). Also the host rule the surface's navigation
// filter uses (`src/sunnah/hosts.ts`, mirrored by `src-tauri/src/sunnah.rs`).
import { describe, expect, test } from "vitest";
import { buildHideRules, buildHideStylesheet, buildInjectScript, HIDE_STYLE_ID } from "../../src/sunnah/stylesheet";
import { isAllowedNavigation, isAllowedUrl } from "../../src/sunnah/hosts";
import { seedConfig } from "../../src/config/seed";

/** The rules jsdom's CSS parser reads from `css`, as `selector -> display value`. */
function parsed(css: string): Array<[string, string, string]> {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
  const rules = Array.from(style.sheet!.cssRules) as CSSStyleRule[];
  style.remove();
  return rules.map((r) => [r.selectorText, r.style.getPropertyValue("display"), r.style.getPropertyPriority("display")]);
}

describe("US-037 hide stylesheet", () => {
  test("US-037-AC2: each selector becomes its own rule setting display none (important)", () => {
    const css = buildHideStylesheet(["#footer", ".crumbs", "nav.top"]);
    expect(parsed(css)).toEqual([
      ["#footer", "none", "important"],
      [".crumbs", "none", "important"],
      ["nav.top", "none", "important"],
    ]);
  });

  test("US-037-AC2: an empty selector list builds an empty stylesheet (nothing hidden)", () => {
    expect(buildHideStylesheet([])).toBe("");
    expect(parsed(buildHideStylesheet([]))).toEqual([]);
  });

  test("US-037-AC2: a selector containing quotes is kept exactly and still parses", () => {
    const selectors = [`a[href="/search"]`, `div[data-x='it\\'s']`, `[title="say \\"hi\\""]`];
    const css = buildHideStylesheet(selectors);
    for (const s of selectors) expect(css).toContain(`${s} {`);
    expect(parsed(css).map((r) => r[1])).toEqual(["none", "none", "none"]);
    expect(parsed(css).length).toBe(3);
  });

  test("US-037-AC2: one rule per selector, so an invalid one cannot cancel the others", () => {
    // jsdom does not reject invalid selectors; the real engines are checked in
    // tests/browser/us-037-hide.spec.ts. Here: the rule shape.
    expect(buildHideStylesheet(["#ok-1", "::not-a-selector((", "#ok-2"])).toBe(
      "#ok-1 { display: none !important; }\n::not-a-selector(( { display: none !important; }\n#ok-2 { display: none !important; }\n",
    );
  });

  test("US-037-AC2: a selector that could close the rule early is left out; blank entries are skipped", () => {
    const css = buildHideStylesheet(["#a", "x{} body{display:none", "  ", "", "#b"]);
    expect(parsed(css).map((r) => r[0])).toEqual(["#a", "#b"]);
    expect(css).not.toContain("body");
  });

  test("US-037-AC2: the injected script adds the stylesheet once, with the rules as built", () => {
    const selectors = [`a[href="/x"]`, "#footer"];
    const script = buildInjectScript(selectors);
    document.head.innerHTML = "";
    document.body.innerHTML = `<a href="/x">x</a><div id="footer">f</div><p id="keep">k</p>`;
    // The script is what the native side evaluates in the surface after each page load.
    new Function(script)();
    new Function(script)();
    const styles = document.querySelectorAll(`style#${HIDE_STYLE_ID}`);
    expect(styles.length).toBe(1);
    const rules = Array.from((styles[0] as HTMLStyleElement).sheet!.cssRules, (r) => r.cssText.replace(/\s+/g, " "));
    expect(rules).toEqual(buildHideRules(selectors).map((r) => r.replace(/\s+/g, " ")));
    expect(getComputedStyle(document.querySelector("a")!).display).toBe("none");
    expect(getComputedStyle(document.querySelector("#footer")!).display).toBe("none");
    expect(getComputedStyle(document.querySelector("#keep")!).display).not.toBe("none");
  });

  test("US-037-AC2: a later script replaces the stylesheet's rules (new selectors at the next load)", () => {
    document.head.innerHTML = "";
    document.body.innerHTML = `<div id="a">a</div><div id="b">b</div>`;
    new Function(buildInjectScript(["#a"]))();
    new Function(buildInjectScript(["#b"]))();
    expect(getComputedStyle(document.querySelector("#a")!).display).not.toBe("none");
    expect(getComputedStyle(document.querySelector("#b")!).display).toBe("none");
    expect(document.querySelectorAll(`style#${HIDE_STYLE_ID}`).length).toBe(1);
  });
});

describe("US-037 seeded selectors", () => {
  test("US-037-AC2: the seed config carries hide selectors (unverified, US-037-AC7), each usable as its own rule", () => {
    const seeded = seedConfig().sunnah.hideSelectors;
    expect(seeded.length).toBeGreaterThan(0);
    expect(buildHideRules(seeded)).toHaveLength(seeded.length);
    expect(parsed(buildHideStylesheet(seeded)).map((r) => r[0])).toEqual(seeded);
  });
});

describe("US-037 allowed hosts", () => {
  const hosts = ["sunnah.com"];
  test("US-037-AC4: the configured host and its subdomains over http or https are allowed", () => {
    expect(isAllowedUrl("https://sunnah.com/bukhari:1", hosts)).toBe(true);
    expect(isAllowedUrl("https://www.sunnah.com/", hosts)).toBe(true);
    expect(isAllowedUrl("http://SUNNAH.com/x", hosts)).toBe(true);
  });

  test("US-037-AC4: any other host, a look-alike host or another scheme is refused", () => {
    expect(isAllowedUrl("https://example.com/", hosts)).toBe(false);
    expect(isAllowedUrl("https://notsunnah.com/", hosts)).toBe(false);
    expect(isAllowedUrl("https://sunnah.com.evil.test/", hosts)).toBe(false);
    expect(isAllowedUrl("javascript:alert(1)", hosts)).toBe(false);
    expect(isAllowedUrl("file:///etc/passwd", hosts)).toBe(false);
    expect(isAllowedUrl("not a url", hosts)).toBe(false);
    expect(isAllowedUrl("https://sunnah.com/", [])).toBe(false);
  });

  test("US-037-AC4: empty frames may load in the surface, other documents may not", () => {
    expect(isAllowedNavigation("about:blank", hosts)).toBe(true);
    expect(isAllowedNavigation("about:srcdoc", hosts)).toBe(true);
    expect(isAllowedNavigation("about:config", hosts)).toBe(false);
    expect(isAllowedNavigation("data:text/html,<p>x</p>", hosts)).toBe(false);
    expect(isAllowedNavigation("tauri://localhost/index.html", hosts)).toBe(false);
    expect(isAllowedNavigation("https://ads.example.net/frame", hosts)).toBe(false);
    expect(isAllowedNavigation("https://sunnah.com/x", hosts)).toBe(true);
  });
});
