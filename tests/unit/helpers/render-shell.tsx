// Test helper: renders the host shell on the in-memory bridge with a given config file.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryBridge, type MemoryBridge } from "../../../src/platform/memory";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import { seedConfig } from "../../../src/config/seed";
import type { AppConfig, MenuNode, ResourceNode } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import type { HostBridge } from "../../../src/platform/bridge";

export const FIXED_CLOCK = { now: () => new Date("2026-12-03T10:00:00.000Z") };

/** A config file text built from the seed with `edit` applied (the seed is never mutated). */
export function configText(edit: (c: AppConfig) => void = () => undefined): string {
  const c = seedConfig();
  edit(c);
  return `${JSON.stringify(c, null, 2)}\n`;
}

export async function renderShell(
  options: {
    edit?: (c: AppConfig) => void;
    files?: Record<string, string>;
    /** Replace some host bridge methods (for example to make one fail). */
    override?: (host: HostBridge) => Partial<HostBridge>;
  } = {},
) {
  const mem: MemoryBridge = createMemoryBridge(null, {
    files: options.files ?? (options.edit ? { "config.json": configText(options.edit) } : {}),
  });
  const bridge: HostBridge = options.override ? { ...mem.host, ...options.override(mem.host) } : mem.host;
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={bridge} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  return { mem, store: () => store!, ...utils };
}

export const viewName = () => document.querySelector("[data-view]")?.getAttribute("data-view");
export const viewParams = () => JSON.parse(document.querySelector("[data-view]")?.getAttribute("data-view-params") ?? "null");
export const crumbs = () => Array.from(document.querySelectorAll("[data-crumb]")).map((e) => e.textContent);

/** Click any element (inside act). */
export const press = (el: Element | null) => fireEvent.click(el!);

export function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

export { act, fireEvent, screen, waitFor, within };
import { expect } from "vitest";

/** Narrow a node to a menu in a test edit. */
export const menu = (n: ResourceNode) => n as MenuNode;
