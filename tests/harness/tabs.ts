/** Walks the tabs of the open view (US-063-AC1, US-064) in the browser tests. */
import type { Page } from "@playwright/test";
import { isMenu, type MenuNode, type ResourceNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode } from "../../src/nav/model";
import { tabsOf } from "../../src/nav/tabs";

export const openTab = (page: Page, id: string) => page.locator(`.outlet [data-tab="${id}"]`).click();

export const resourceTabs = () => tabsOf(findNode(seedConfig().resources, RESOURCES_LIST_ID) as MenuNode);

/** Open the Resources tab that holds the node `id`. */
export async function openTabOf(page: Page, id: string) {
  const holds = (nodes: ResourceNode[]): boolean => nodes.some((n) => n.id === id || (isMenu(n) && holds(n.children)));
  await openTab(page, resourceTabs().find((t) => holds(t.nodes))!.id);
}
