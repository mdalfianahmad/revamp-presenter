// Session 5 test helper: the shipped host shell on the in-memory bridge, with pages the bridge
// serves and PDFs it holds, plus navigation to an item of the READ list.
import { readFileSync } from "node:fs";
import { expect } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import { isMenu, type AppConfig, type ResourceNode } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import { createMemoryBridge, type MemoryBridge, type MemoryPage } from "../../../src/platform/memory";
import { jsonUrl } from "../../../src/pages/url";
import { configText, FIXED_CLOCK } from "./render-shell";

export const read = (p: string) => readFileSync(p, "utf8");
export const DOA_JSON = read("tests/fixtures/revamp/doa-before-studying.format-json.json");
export const DOA_HTML = read("tests/fixtures/revamp/doa-before-studying.html");
export const TEXT_ONLY_JSON = read("tests/fixtures/pages/text-only.format-json.json");
export const HOSTILE_JSON = read("tests/fixtures/pages/hostile.format-json.json");

export const JSON_TYPE = "application/json;charset=utf-8";
export const HTML_TYPE = "text/html;charset=utf-8";

/** Pages served as the JSON form of `url` (what the app asks for first). */
export const jsonPage = (url: string, body: string, status = 200): Record<string, MemoryPage> => ({
  [jsonUrl(url)]: { status, contentType: JSON_TYPE, body },
});

/** A page node for the test READ list. */
export const pageNode = (id: string, url: string, render?: "auto" | "slides" | "text"): ResourceNode =>
  ({ id, label: `Page ${id}`, type: "page", url, ...(render ? { render } : {}) }) as ResourceNode;

export interface PagesShellOptions {
  /** Replaces the READ list's items (Home, REVAMP, READ). */
  items?: ResourceNode[];
  edit?: (c: AppConfig) => void;
  pages?: Record<string, MemoryPage>;
  pdfFiles?: Record<string, Uint8Array>;
  /** The files packed with the app, by path (default: fetched from the page's origin). */
  bundled?: Record<string, Uint8Array>;
  /** Presenting state the bridge holds at start. */
  seed?: unknown;
}

export async function renderPagesShell(options: PagesShellOptions = {}) {
  const mem: MemoryBridge = createMemoryBridge(options.seed ?? null, {
    files: {
      "config.json": configText((c) => {
        if (options.items) {
          const revamp = c.resources.children.find((n) => n.id === "revamp");
          const read = revamp && isMenu(revamp) ? revamp.children.find((n) => n.id === "read") : undefined;
          if (read && isMenu(read)) read.children = options.items;
        }
        options.edit?.(c);
      }),
    },
    pages: options.pages ?? {},
    pdfFiles: options.pdfFiles,
    bundled: options.bundled,
    clock: FIXED_CLOCK,
  });
  const published: unknown[] = [];
  await mem.audience.onPresenting((s) => published.push(s));
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  await waitFor(() => expect(published.length).toBeGreaterThan(0));
  return { mem, published, store: () => store!, ...utils };
}

const clickButton = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

/** Home → REVAMP → READ, then the row whose label is `label`. */
export function openItem(label: string) {
  if (!document.querySelector('[data-view="list"]')) {
    clickButton("REVAMP");
    clickButton("READ");
  }
  const row = document.querySelector(`[data-view="list"] [data-label="${label}"]`);
  expect(row, `row ${label}`).not.toBeNull();
  fireEvent.click(row!);
}

export const currentView = () => document.querySelector("[data-view]")?.getAttribute("data-view");
export const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? null;
