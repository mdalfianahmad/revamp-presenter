// Session 6 test helper: the shipped host shell on the in-memory bridge with an offline cache
// that already holds pages (and images), and bridge methods a test can hold or replace.
import { expect } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import { isMenu, type AppConfig, type ResourceNode } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import { encodeBody } from "../../../src/offline/record";
import type { FoundKind } from "../../../src/nav/tags";
import type { ExtractedPage } from "../../../src/pages/extract";
import type { HostBridge } from "../../../src/platform/bridge";
import { createMemoryBridge, type MemoryBridge, type MemoryImage, type MemoryPage } from "../../../src/platform/memory";
import { configText, FIXED_CLOCK } from "./render-shell";

export interface CachedPageSeed {
  url: string;
  page: ExtractedPage;
  found: FoundKind;
  /** The stored fetch date (ISO 8601). */
  at: string;
}

export interface OfflineShellOptions {
  items?: ResourceNode[];
  /** Keep only the READ list holding `items`: no other page node is in the tree. */
  isolate?: boolean;
  edit?: (c: AppConfig) => void;
  pages?: Record<string, MemoryPage>;
  images?: Record<string, MemoryImage>;
  /** Pages already in the cache at start. */
  cached?: CachedPageSeed[];
  /** Replace some host bridge methods (to hold a fetch, say). */
  override?: (host: HostBridge, mem: MemoryBridge) => Partial<HostBridge>;
}

export async function renderOfflineShell(options: OfflineShellOptions = {}) {
  return renderOfflineShellOn(undefined, options);
}

/** The same, on a memory bridge the test made itself (to seed it with a different clock, say). */
export async function renderOfflineShellOn(existing: MemoryBridge | undefined, options: OfflineShellOptions = {}) {
  const mem: MemoryBridge = existing ?? createMemoryBridge(null, {
    files: {
      "config.json": configText((c) => {
        if (options.items) {
          const revamp = c.resources.children.find((n) => n.id === "revamp");
          const read = revamp && isMenu(revamp) ? revamp.children.find((n) => n.id === "read") : undefined;
          if (read && isMenu(read)) read.children = options.items;
          if (options.isolate && revamp && isMenu(revamp) && read) {
            revamp.children = [read];
            c.resources.children = [revamp];
          }
        }
        options.edit?.(c);
      }),
    },
    pages: options.pages ?? {},
    images: options.images ?? {},
    clock: FIXED_CLOCK,
  });
  if (existing) {
    await existing.host.configSave(
      configText((c) => {
        if (options.items) {
          const revamp = c.resources.children.find((n) => n.id === "revamp");
          const read = revamp && isMenu(revamp) ? revamp.children.find((n) => n.id === "read") : undefined;
          if (read && isMenu(read)) read.children = options.items;
          if (options.isolate && revamp && isMenu(revamp) && read) {
            revamp.children = [read];
            c.resources.children = [revamp];
          }
        }
        options.edit?.(c);
      }),
      2,
    );
  }
  for (const c of options.cached ?? []) mem.seedCachePage(c.url, c.at, encodeBody(c.page, c.found));
  const bridge: HostBridge = options.override ? { ...mem.host, ...options.override(mem.host, mem) } : mem.host;
  const published: unknown[] = [];
  await mem.audience.onPresenting((s) => published.push(s));
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={bridge} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  await waitFor(() => expect(published.length).toBeGreaterThan(0));
  return { mem, bridge, published, store: () => store!, ...utils };
}

/** A promise a test settles by hand. */
export function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** `URL.createObjectURL` for jsdom (it has none): blob URLs the test can look up. */
export function installBlobUrls() {
  const blobs = new Map<string, Blob>();
  let n = 0;
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  URL.createObjectURL = (blob: Blob | MediaSource) => {
    const url = `blob:revamp-test/${++n}`;
    blobs.set(url, blob as Blob);
    return url;
  };
  URL.revokeObjectURL = (url: string) => void blobs.delete(url);
  return {
    blobs,
    restore() {
      URL.createObjectURL = original.create;
      URL.revokeObjectURL = original.revoke;
    },
  };
}
