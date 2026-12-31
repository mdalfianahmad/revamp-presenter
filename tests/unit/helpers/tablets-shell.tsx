// Test helper (session 28): the SHIPPED host shell on the in-memory bridge with a modelled tablet
// server (`remote` options of the memory bridge) and a given monitor list. Only `setInterval` and
// `clearInterval` are faked, so the card's status refresh can be moved by whole seconds.
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";
import jsQR from "jsqr";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import type { AppConfig } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import type { MonitorReport } from "../../../src/displays/types";
import type { HostBridge } from "../../../src/platform/bridge";
import { createMemoryBridge, type MemoryBridge, type MemoryOptions } from "../../../src/platform/memory";
import { setSecondDisplay } from "../../../src/presenting/screen";
import { configText, FIXED_CLOCK } from "./render-shell";
import { registerFixtureViews, resetFixtures } from "./presenting-shell";
import { report, LAPTOP, PROJECTOR } from "./displays";
import { settle } from "./displays-shell";
import { openTabId } from "./tabs";

export interface TabletsShellOptions {
  monitors?: MonitorReport;
  edit?: (c: AppConfig) => void;
  remote?: MemoryOptions["remote"];
  /** Replace some host bridge methods. */
  override?: (host: HostBridge) => Partial<HostBridge>;
}

export async function renderTabletsShell(options: TabletsShellOptions = {}) {
  setSecondDisplay(true);
  resetFixtures();
  registerFixtureViews();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const mem: MemoryBridge = createMemoryBridge(null, {
    files: { "config.json": configText(options.edit) },
    monitors: options.monitors ?? report([LAPTOP, PROJECTOR]),
    remote: options.remote,
  });
  const bridge: HostBridge = options.override ? { ...mem.host, ...options.override(mem.host) } : mem.host;
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={bridge} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  await settle();
  return { mem, store: () => store!, ...utils };
}

/** Open Settings from the rail and return the Tablet displays card. */
export async function openTabletsCard(): Promise<HTMLElement> {
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  openTabId("tablets");
  const card = await waitFor(() => {
    const c = document.querySelector<HTMLElement>('[data-card="tablets"]');
    expect(c).not.toBeNull();
    return c!;
  });
  await settle();
  return card;
}

export const card = () => document.querySelector<HTMLElement>('[data-card="tablets"]')!;
export const field = (name: string) => card().querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;
export const toggle = async () => {
  fireEvent.click(field("remote-enabled"));
  await settle();
};
export const savedConfig = (mem: MemoryBridge) => JSON.parse(mem.files()["config.json"]) as AppConfig;
export const saves = (mem: MemoryBridge) => mem.mutations.filter((m) => m === "configSave").length;
export const applies = (mem: MemoryBridge) => mem.mutations.filter((m) => m === "remoteApply").length;
/** The listed addresses, in order, as the text the person sees and can select. */
export const addresses = () => Array.from(card().querySelectorAll("[data-address]"), (e) => e.querySelector("[data-address-url]")!.textContent);
export const addressRow = (url: string) => card().querySelector<HTMLElement>(`[data-address="${url}"]`)!;
export const message = () => card().querySelector("[data-remote-message]")?.textContent ?? null;
export const connected = () => card().querySelector("[data-remote-clients]")?.textContent ?? null;
export const inlineError = (name: string) => {
  const input = field(name);
  const id = input.getAttribute("aria-describedby");
  return id ? document.getElementById(id)?.textContent ?? null : null;
};

/** Type a draft into a field keystroke by keystroke (no commit). */
export async function typeInto(name: string, text: string) {
  const input = field(name);
  for (let i = 1; i <= text.length; i++) fireEvent.change(input, { target: { value: text.slice(0, i) } });
  if (text.length === 0) fireEvent.change(input, { target: { value: "" } });
  await settle();
}
export async function enter(name: string) {
  fireEvent.keyDown(field(name), { key: "Enter" });
  await settle();
}
export async function blur(name: string) {
  fireEvent.blur(field(name));
  await settle();
}

/** Move the faked interval clock forward, then let the work finish. */
export async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await settle();
}

/**
 * Read the QR code the card draws: the modules of its SVG path (unit squares `M<x> <y>h1v1h-1z`)
 * are painted at 4 pixels a module on white and decoded with `jsqr`. Null when nothing decodes.
 */
export function decodeDrawnQr(): string | null {
  const svg = card().querySelector("svg[data-qr]");
  if (!svg) return null;
  const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
  const d = svg.querySelector("path")!.getAttribute("d")!;
  const px = 4;
  const width = w * px;
  const height = h * px;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const m of d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const [x, y] = [Number(m[1]), Number(m[2])];
    for (let j = 0; j < px; j++) {
      for (let i = 0; i < px; i++) {
        const k = ((y * px + j) * width + x * px + i) * 4;
        data[k] = data[k + 1] = data[k + 2] = 0;
      }
    }
  }
  // Every module of the path was a unit square: nothing else is drawn in the path.
  expect(d.replace(/M\d+ \d+h1v1h-1z/g, "")).toBe("");
  return jsQR(data, width, height)?.data ?? null;
}
