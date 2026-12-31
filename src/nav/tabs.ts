/**
 * A list as tabs (US-064). Pure. A section's groups are a tab each; items directly in a section, or
 * in the list itself, get a tab under that section's or list's own label, so nothing is hidden
 * whatever the website or Settings puts where.
 */
import { isMenu, type MenuNode, type ResourceNode } from "../config/schema";
import type { NavEntry } from "./model";

export interface ListTab {
  id: string;
  label: string;
  nodes: ResourceNode[];
}

const own = (menu: MenuNode) => menu.children.filter((n) => !isMenu(n));
const asTab = ({ id, label }: MenuNode, nodes: ResourceNode[]): ListTab => ({ id, label, nodes });

export function tabsOf(list: MenuNode): ListTab[] {
  const tabs = own(list).length > 0 ? [asTab(list, own(list))] : [];
  for (const section of list.children.filter(isMenu)) {
    const groups = section.children.filter(isMenu);
    if (own(section).length > 0 || groups.length === 0) tabs.push(asTab(section, own(section)));
    tabs.push(...groups.map((g) => asTab(g, g.children)));
  }
  return tabs;
}

/** The tab an entry has open (`params.tab`): the first when none was chosen, or the chosen one is gone. */
export function openTab<T extends { id: string }>(tabs: readonly T[], entry: NavEntry): T | undefined {
  return tabs.find((t) => t.id === entry.params?.tab) ?? tabs[0];
}
