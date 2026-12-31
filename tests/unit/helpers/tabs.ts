/** Walks the tabs of the open view (US-063-AC1, US-064) for tests that need what is on another tab. */
import { fireEvent } from "@testing-library/react";

const tabs = () => Array.from(document.querySelectorAll<HTMLElement>('.outlet [role="tab"]'));

export const openTabId = (id: string) => void fireEvent.click(document.querySelector(`.outlet [data-tab="${id}"]`)!);

/** Open each tab in order and collect `read()`. */
export function onEachTab<T>(read: () => T[]): T[] {
  return tabs().flatMap((_, i) => {
    fireEvent.click(tabs()[i]);
    return read();
  });
}

/** Open the tab that shows `selector`, and return the element. */
export function findOnTabs(selector: string): HTMLElement | null {
  for (let i = 0; i < Math.max(tabs().length, 1); i++) {
    const hit = document.querySelector<HTMLElement>(selector);
    if (hit) return hit;
    if (tabs()[i]) fireEvent.click(tabs()[i]);
  }
  return document.querySelector<HTMLElement>(selector);
}
