// US-052-AC14: the built-output scan must be able to fail (US-004-AC5 rule): it reports each
// feature newer than the Chrome 105 baseline in bad input, and nothing in plain old code.
import { describe, expect, test } from "vitest";
import { BASELINE_CHROME, NEWER_CSS, NEWER_JS, newerThanBaseline, reachable } from "../harness/built-scan";

describe("US-052-AC14 built-output scan", () => {
  test("US-052-AC14: every listed feature really is newer than the baseline", () => {
    expect(BASELINE_CHROME).toBe(105);
    for (const f of [...NEWER_JS, ...NEWER_CSS]) expect(f.chrome, f.name).toBeGreaterThan(BASELINE_CHROME);
  });

  test("US-052-AC14: bad JS and CSS are reported, one line per feature", () => {
    const js = 'const a=[3,1].toSorted();const b=Promise.withResolvers();const c=Object.groupBy(x,f);new Set().isSubsetOf(s);';
    expect(newerThanBaseline("x.js", js).map((l) => l.split(": ")[1])).toEqual([
      "Array.prototype.toSorted (Chrome 110)",
      "Object.groupBy / Map.groupBy (Chrome 117)",
      "Promise.withResolvers (Chrome 119)",
      "Set methods (union, intersection, ...) (Chrome 122)",
    ]);
    const css = ".a{height:100dvh;color:color-mix(in srgb,red,blue)}.b{text-wrap:balance}.c{.d{color:red}}.e{color:light-dark(#000,#fff)}";
    expect(newerThanBaseline("x.css", css).map((l) => l.split(": ")[1])).toEqual([
      "dvh, svh and lvh units (Chrome 108)",
      "color-mix() (Chrome 111)",
      "text-wrap (Chrome 114)",
      "light-dark() (Chrome 123)",
    ]);
  });

  test("US-052-AC14: plain code of the baseline (at, findLast, hasOwn, structuredClone, :has, container queries, @layer) is not reported", () => {
    const js = "[1].at(-1);[1].findLast(f);Object.hasOwn(o,'a');structuredClone(x);new ResizeObserver(f);window.addEventListener('resize',f);";
    const css = ".a:has(.b){color:red}@container (min-width:10px){.a{margin:0}}@layer base{.a{padding:0}}.c{height:100vh;transform:scale(.5)}.d{text-wrap:wrap}".replace(".d{text-wrap:wrap}", "");
    expect(newerThanBaseline("ok.js", js)).toEqual([]);
    expect(newerThanBaseline("ok.css", css)).toEqual([]);
    expect(newerThanBaseline("font.woff2", "toSorted(")).toEqual([]);
  });

  test("US-052-AC14: react-dom's own startViewTransition call (for <ViewTransition>, never rendered here) is allowed; any other call is reported", () => {
    expect(newerThanBaseline("react.js", "var u=l.startViewTransition({update:function(){r()}})")).toEqual([]);
    expect(newerThanBaseline("app.js", "document.startViewTransition(()=>{render()})")).toEqual(["app.js: document.startViewTransition (Chrome 111)"]);
  });

  test("US-052-AC14: reachable follows every script and style the page names, and only those", () => {
    const files: Record<string, string> = {
      "dist/remote.html": '<script src="/assets/remote-1.js"></script><link href="/assets/remote-1.css"><link href="/assets/shared-2.js">',
      "dist/assets/remote-1.js": 'import{a}from"./shared-2.js";import("./late-3.js")',
      "dist/assets/remote-1.css": "",
      "dist/assets/shared-2.js": 'export const a=1;',
      "dist/assets/late-3.js": "",
      "dist/assets/host-4.js": 'import"./shared-2.js"',
    };
    expect(reachable("dist", "remote.html", (p) => files[p])).toEqual(["late-3.js", "remote-1.css", "remote-1.js", "remote.html", "shared-2.js"]);
  });
});
