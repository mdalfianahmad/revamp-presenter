// Session 6 test helper: a prepare run on the in-memory bridge with the disk page store, without a screen.
import { readFileSync } from "node:fs";
import { createDiskPageStore } from "../../../src/offline/disk-store";
import { runPrepare, type PrepareEnv, type PrepareProgress, type PrepareSummary, type PrepareTarget } from "../../../src/offline/prepare";
import { createLogger } from "../../../src/log/report";
import { createMemoryBridge, type MemoryBridge, type MemoryImage, type MemoryOptions, type MemoryPage } from "../../../src/platform/memory";
import type { HostBridge } from "../../../src/platform/bridge";
import { jsonUrl } from "../../../src/pages/url";

export const FIXED_CLOCK = { now: () => new Date("2026-12-03T10:00:00.000Z") };
export const read = (p: string) => readFileSync(p, "utf8");
export const DOA_JSON = read("tests/fixtures/revamp/doa-before-studying.format-json.json");
export const DOA_HTML = read("tests/fixtures/revamp/doa-before-studying.html");
export const TEXT_ONLY_JSON = read("tests/fixtures/pages/text-only.format-json.json");
export const JSON_TYPE = "application/json;charset=utf-8";

export const jsonPage = (url: string, body: string, status = 200): Record<string, MemoryPage> => ({
  [jsonUrl(url)]: { status, contentType: JSON_TYPE, body },
});

/** A page whose JSON form lists `images` as slides. */
export const slidesBody = (title: string, images: string[]) =>
  JSON.stringify({ mainContent: `<h1>${title}</h1>${images.map((u) => `<img src="${u}">`).join("")}`, collection: { title } });

export const bytesOf = (i: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, i, i + 1, 0x0a, 0x0a]);
export const png = (i: number): MemoryImage => ({ contentType: "image/png", bytes: bytesOf(i) });
export const IMG = (name: string) => `https://images.squarespace-cdn.com/content/v1/x/${name}.PNG`;

export const target = (id: string, url: string, label = `Page ${id}`): PrepareTarget => ({ id, label, url });

export interface Harness {
  mem: MemoryBridge;
  bridge: HostBridge;
  /** The urls the run asks for, per node id: edit with `urls.set`. */
  urls: Map<string, string>;
  progress: PrepareProgress[];
  stopWhen: (fn: (p: PrepareProgress) => boolean) => void;
  run(targets: PrepareTarget[]): Promise<PrepareSummary>;
}

export function harness(options: MemoryOptions & { override?: (host: HostBridge, mem: MemoryBridge) => Partial<HostBridge> } = {}): Harness {
  const mem = createMemoryBridge(null, { ...options, clock: FIXED_CLOCK, pages: options.pages ?? {}, images: options.images ?? {} });
  const bridge: HostBridge = options.override ? { ...mem.host, ...options.override(mem.host, mem) } : mem.host;
  const urls = new Map<string, string>();
  const progress: PrepareProgress[] = [];
  let stop: (p: PrepareProgress) => boolean = () => false;
  let stopped = false;
  return {
    mem,
    bridge,
    urls,
    progress,
    stopWhen: (fn) => {
      stop = fn;
    },
    run(targets) {
      for (const t of targets) if (!urls.has(t.id)) urls.set(t.id, t.url);
      const env: PrepareEnv = {
        bridge,
        store: createDiskPageStore(bridge),
        logger: createLogger(bridge, FIXED_CLOCK),
        targets,
        currentUrl: (id) => urls.get(id),
        stopRequested: () => stopped,
        onProgress: (p) => {
          progress.push(p);
          if (stop(p)) stopped = true;
        },
      };
      return runPrepare(env);
    },
  };
}
