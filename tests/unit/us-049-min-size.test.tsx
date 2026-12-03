// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { waitFor } from "@testing-library/react";
import { createMemoryBridge } from "../../src/platform/memory";
import { HOST_MIN_WINDOW } from "../../src/presenting/limits";
import { renderPresentingShell } from "./helpers/presenting-shell";

describe("US-049-AC4: the host window has a minimum size", () => {
  test("US-049-AC4: the limit is 1024 x 600", () => {
    expect(HOST_MIN_WINDOW).toEqual({ width: 1024, height: 600 });
  });

  test("US-049-AC4: on start the host asks the window for a minimum size of 1024 x 600", async () => {
    const shell = await renderPresentingShell();
    await waitFor(() => expect(shell.mem.minWindowSize()).toEqual({ width: 1024, height: 600 }));
  });

  test("US-049-AC4: the memory bridge starts with no minimum (the request comes from the host)", () => {
    expect(createMemoryBridge().minWindowSize()).toBeNull();
  });

  test("US-049-AC4: only the host window may set its minimum size, through Tauri's set-min-size permission", () => {
    const host = JSON.parse(readFileSync("src-tauri/capabilities/host.json", "utf8")) as { permissions: string[] };
    const audience = JSON.parse(readFileSync("src-tauri/capabilities/audience.json", "utf8")) as { permissions: string[] };
    expect(host.permissions).toContain("core:window:allow-set-min-size");
    expect(audience.permissions.some((p) => p.includes("min-size"))).toBe(false);
    const tauri = readFileSync("src/platform/tauri.ts", "utf8");
    expect(tauri).toMatch(/getCurrentWindow\(\)\s*\.setMinSize\(new LogicalSize\(width, height\)\)/);
  });
});
