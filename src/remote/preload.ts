/**
 * Slides and PDF pages next to the current one are fetched as soon as a page is shown, so a page
 * turn does not wait for a download (US-052-AC8). Which image a slide draws is the renderer's own
 * rule (`slideSource`).
 */
import { slideSource } from "../audience/render/AudienceRenderer";
import type { AudienceView, SlidesPayload } from "../presenting/types";

/** The images within `distance` pages of the current one, the current one not included. */
export function neighbourImages(view: AudienceView | null, distance: number): string[] {
  if (!view || view.audience !== "live" || !view.live) return [];
  const { live } = view;
  let urls: string[];
  let current: number;
  if (live.kind === "slides") {
    const payload = live.payload as SlidesPayload;
    urls = payload.images.map((_, i) => slideSource({ ...payload, index: i }));
    current = payload.index;
  } else if (live.kind === "pdf") {
    urls = live.payload.pages;
    current = live.payload.page - 1;
  } else return [];
  const out: string[] = [];
  for (let step = 1; step <= distance; step++) {
    for (const i of [current - step, current + step]) {
      if (i >= 0 && i < urls.length && !out.includes(urls[i])) out.push(urls[i]);
    }
  }
  return out;
}

export interface Preloader {
  /** Hold exactly these images: start the new ones, let go of the others. */
  want(urls: string[]): void;
  clear(): void;
}

export function createPreloader(load: (url: string) => { release(): void }): Preloader {
  const held = new Map<string, { release(): void }>();
  return {
    want(urls) {
      for (const [url, h] of [...held]) {
        if (!urls.includes(url)) {
          h.release();
          held.delete(url);
        }
      }
      for (const url of urls) if (!held.has(url)) held.set(url, load(url));
    },
    clear() {
      for (const h of held.values()) h.release();
      held.clear();
    },
  };
}
