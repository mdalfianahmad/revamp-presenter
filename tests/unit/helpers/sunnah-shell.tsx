// Test helper (session 8): the shipped host shell on the in-memory bridge, with the Sunnah
// surface and the window capture modelled by the bridge (`src/platform/memory.ts`).
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import type { AppConfig } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import type { HostBridge } from "../../../src/platform/bridge";
import { createMemoryBridge, type MemoryOptions, type MemoryPage } from "../../../src/platform/memory";
import { configText, FIXED_CLOCK } from "./render-shell";

export const SEED_SUNNAH = "https://sunnah.com";

/** sunnah.com answers a non-browser client with a Cloudflare challenge (NOTES.md "Sandbox facts"). */
export const CHALLENGE: MemoryPage = { status: 403, contentType: "text/html; charset=UTF-8", body: "<!DOCTYPE html><title>Just a moment...</title>" };

export async function renderSunnahShell(
  options: {
    edit?: (c: AppConfig) => void;
    pages?: Record<string, MemoryPage>;
    memory?: Omit<MemoryOptions, "files" | "pages">;
    seed?: unknown;
    override?: (host: HostBridge) => Partial<HostBridge>;
  } = {},
) {
  const mem = createMemoryBridge(options.seed ?? null, {
    files: { "config.json": configText(options.edit) },
    pages: options.pages ?? { [SEED_SUNNAH]: CHALLENGE },
    clock: FIXED_CLOCK,
    ...options.memory,
  });
  const bridge: HostBridge = options.override ? { ...mem.host, ...options.override(mem.host) } : mem.host;
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={bridge} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  return { mem, bridge, store: () => store!, ...utils };
}

export const railButton = (id: string) => document.querySelector(`[data-rail="${id}"]`) as HTMLButtonElement;

/** Open the Sunnah view from the rail. */
export function openSunnah() {
  fireEvent.click(railButton("sunnah"));
}

export const sunnahState = () => document.querySelector("[data-sunnah-state]")?.getAttribute("data-sunnah-state") ?? null;
export const waitSunnah = (state: string) => waitFor(() => expect(sunnahState()).toBe(state));
export const sunnahMessage = () => document.querySelector("[data-sunnah-message]")?.textContent ?? null;

export { act, fireEvent, screen, waitFor };
