// Test helper (session 9): the shipped host shell on the in-memory bridge with a modelled updater
// (running version, feed, install outcome). Versions and feeds are fixtures (US-045-AC9).
import { readFileSync } from "node:fs";
import { act, render } from "@testing-library/react";
import { expect } from "vitest";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import type { AppConfig } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import { createMemoryBridge, type MemoryBridge, type MemoryUpdate } from "../../../src/platform/memory";
import { configText, FIXED_CLOCK } from "./render-shell";

/** The running version every update test uses (never the project's own). */
export const RUNNING = "1.4.0";

/** A fixture feed file's exact text: `1.4.0`, `1.4.1`, `1.10.0`, `1.3.9` or `malformed`. */
export const feedFile = (name: string) => readFileSync(`tests/fixtures/updates/feed-${name}.json`, "utf8");

export async function renderUpdatesShell(options: { update?: MemoryUpdate; edit?: (c: AppConfig) => void; seed?: unknown } = {}) {
  const mem: MemoryBridge = createMemoryBridge(options.seed ?? null, {
    files: { "config.json": configText(options.edit) },
    update: { version: RUNNING, ...options.update },
  });
  const published: unknown[] = [];
  await mem.audience.onPresenting((s) => published.push(s));
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  // No `waitFor` here: it polls with `setTimeout`, which a test may have faked. React and the
  // in-memory bridge only need promise turns.
  for (let i = 0; i < 50 && !document.querySelector("[data-view]"); i++) await act(async () => undefined);
  expect(document.querySelector("[data-view]")).not.toBeNull();
  return { mem, published, store: () => store!, ...utils };
}

/** Let pending promises and React updates run. */
export async function settle(times = 5) {
  for (let i = 0; i < times; i++) await act(async () => undefined);
}

export const banner = () => document.querySelector<HTMLElement>("[data-update-banner]");
export const bannerButton = (name: string) =>
  Array.from(banner()?.querySelectorAll("button") ?? []).find((b) => b.textContent === name) ?? null;
