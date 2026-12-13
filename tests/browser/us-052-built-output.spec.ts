/**
 * US-052-AC14 on the production bundle: the tablet page and every script and style it loads use no
 * browser feature newer than the baseline (Chrome 105, PRD 8.5), carry no Tauri code, and do not
 * pull in the host window's code. (Runs after `npm run build`; the contract tests for each feature
 * the stream and the scaling rely on are tests/contract/us-052-*.spec.ts.)
 */
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { newerThanBaseline, reachable } from "../harness/built-scan";

const files = reachable("dist", "remote.html");

test("US-052-AC14: the built tablet page and everything it loads use no browser feature newer than the baseline", () => {
  expect(files).toContain("remote.html");
  expect(files.filter((f) => f.endsWith(".js")).length).toBeGreaterThanOrEqual(2);
  expect(files.some((f) => f.endsWith(".css"))).toBe(true);
  const found = files.flatMap((f) => newerThanBaseline(f, readFileSync(f === "remote.html" ? "dist/remote.html" : `dist/assets/${f}`, "utf8")));
  expect(found).toEqual([]);
});

test("US-052-AC14: the tablet page's files hold no Tauri code and none of the host window's", () => {
  for (const f of files) {
    const text = readFileSync(f === "remote.html" ? "dist/remote.html" : `dist/assets/${f}`, "utf8");
    expect(text.includes("__TAURI") || text.includes("@tauri-apps") || text.includes("plugin:"), f).toBe(false);
  }
  expect(files.filter((f) => /^(host|audience|pdfjs)/.test(f))).toEqual([]);
});

test("US-052-AC14: the viewport meta forbids zooming and no inline script or style is in the page (it loads under the server's policy)", () => {
  const html = readFileSync("dist/remote.html", "utf8");
  expect(html).toContain("user-scalable=no");
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>[^<]/);
  expect(html).not.toMatch(/<style|\sstyle=/);
});
