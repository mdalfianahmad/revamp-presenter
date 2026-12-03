// Test helper (session 7): the shipped host shell on the in-memory bridge with the real bundled
// Quran files, plus small readers for the Quran view.
import { expect } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import type { AppConfig } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import type { AudienceViewport } from "../../../src/platform/bridge";
import { createMemoryBridge, type MemoryBridge } from "../../../src/platform/memory";
import type { LiveContent, PresentingState } from "../../../src/presenting/types";
import { configText, FIXED_CLOCK } from "./render-shell";
import { bundledFiles } from "./quran-data";

export interface QuranShellOptions {
  edit?: (c: AppConfig) => void;
  /** Config folder files (overrides `edit`). */
  files?: Record<string, string>;
  /** Bundled files the bridge serves (default: the real data files). */
  bundled?: Record<string, Uint8Array>;
  audienceViewport?: AudienceViewport | null;
  seed?: unknown;
}

export async function renderQuranShell(options: QuranShellOptions = {}) {
  const mem: MemoryBridge = createMemoryBridge(options.seed ?? null, {
    files: options.files ?? { "config.json": configText(options.edit) },
    bundled: options.bundled ?? bundledFiles(),
    audienceViewport: options.audienceViewport,
  });
  const published: unknown[] = [];
  await mem.audience.onPresenting((s) => published.push(s));
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  return { mem, published, store: () => store!, ...utils };
}

/** Open the Quran view from the rail (whole surah at `quran.lastSurah`) and wait for the data. */
export async function openQuranFromRail() {
  fireEvent.click(document.querySelector('[data-rail="quran"]')!);
  await quranReady();
}

/** Open READ item 7 (juz mode at `quran.lastJuz`) and wait for the data. */
export async function openReadJuz() {
  fireEvent.click(screen.getByRole("button", { name: "REVAMP" }));
  fireEvent.click(screen.getByRole("button", { name: "READ" }));
  fireEvent.click(document.querySelector('[data-view="list"] [data-node-id="read-07"]')!);
  await quranReady();
}

export async function quranReady() {
  await waitFor(() => expect(document.querySelector('[data-view="quran"]')?.getAttribute("data-quran-state")).toBe("ready"), { timeout: 5000 });
}

/** Verse references shown in the host list, in order. */
export const shownRefs = () => Array.from(document.querySelectorAll("[data-verse-list] [data-verse]")).map((e) => e.getAttribute("data-verse"));

export const verseItem = (ref: string) => document.querySelector(`[data-verse-list] [data-verse="${ref}"]`);

export const inlineError = () => document.querySelector("[data-inline-error]")?.textContent ?? null;

export const quranInput = () => document.querySelector<HTMLInputElement>("[data-quran-input]")!;

/** Type into the Quran input (each keystroke) without pressing Enter. */
export function typeQuran(value: string) {
  const input = quranInput();
  for (let i = 1; i <= value.length; i++) fireEvent.change(input, { target: { value: value.slice(0, i) } });
}

export function enterQuran(value: string) {
  typeQuran(value);
  fireEvent.keyDown(quranInput(), { key: "Enter" });
}

export const clickButton = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** The last published presenting state. */
export const lastPublished = (published: unknown[]) => published[published.length - 1] as PresentingState;

export const liveQuran = (published: unknown[]) => {
  const live = lastPublished(published).live as LiveContent | null;
  return live && live.kind === "quran" ? live : null;
};
