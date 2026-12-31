/**
 * Brings a list up to date with the website page it follows (US-060, US-061). Pure: no React, no bridge.
 *
 * Three sides are compared: the list now, the site now, and the site at the last read
 * (`site.known`). A difference between the last two is a change made on the site and is applied; a
 * difference between the list and the last read is a change made in Settings and stays.
 *
 * A list inside this one that follows its own page (US-062) is not touched: it has its own read.
 */
import { isMenu, type MenuNode, type PageNode, type ResourceNode } from "../config/schema";
import { seedResources } from "../config/seed";
import { findNode } from "../nav/model";
import type { SiteSection } from "./parse";

export type MergeResult = { status: "ok"; list: MenuNode } | { status: "refused" };

/** More than this share of the known pages gone at once is a broken page, not an edit (US-060-AC5). */
const MAX_REMOVED_SHARE = 0.5;

const has = (o: Record<string, string>, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const isPage = (n: ResourceNode): n is PageNode => n.type === "page";

/** `list` and the nodes in it, without the lists inside it that follow a page of their own. */
function ownNodes(list: MenuNode): ResourceNode[] {
  const below = (n: ResourceNode): ResourceNode[] => (isMenu(n) ? (n.site ? [] : [n, ...n.children.flatMap(below)]) : [n]);
  return [list, ...list.children.flatMap(below)];
}

/** The pages of a followed list, in order. */
export function pagesOf(list: MenuNode): PageNode[] {
  return ownNodes(list).filter(isPage);
}

const seedOf = (list: MenuNode) => findNode(seedResources(), list.id);

/** Before the first read: the seeded pages this list has, by address or (link changed in Settings) by id. */
function firstKnown(list: MenuNode): Record<string, string> {
  const seed = seedOf(list);
  const have = pagesOf(list);
  const known = (seed && isMenu(seed) ? pagesOf(seed) : []).filter((s) => have.some((p) => p.url === s.url || p.id === s.id));
  return Object.fromEntries(known.map((p) => [p.url, p.label]));
}

/** `<prefix>-<last part of the address>`, or that with a number when the list already uses it. */
function freeId(list: MenuNode, name: string): string {
  const base = `${list.site?.idPrefix ?? "res"}-${name}`;
  let id = base;
  for (let n = 2; findNode(list, id); n++) id = `${base}-${n}`;
  return id;
}

export function mergeLibrary(current: MenuNode, page: SiteSection[]): MergeResult {
  const list = structuredClone(current);
  const site = list.site;
  if (!site) return { status: "refused" };

  // Addresses this version leaves out count as well as the saved ones (a new bundled PDF, US-061-AC4).
  const seed = seedOf(list);
  const exclude = new Set([...site.exclude, ...((seed && isMenu(seed) && seed.site?.exclude) || [])]);
  const wanted = site.sections.map(({ category, id }) => ({
    menu: findNode(list, id),
    groups: page
      .filter((s) => s.category === category)
      .flatMap((s) => s.groups)
      .filter((g) => g.items.length > 0),
  }));
  if (wanted.length === 0 || wanted.some((w) => w.groups.length === 0)) return { status: "refused" };

  const served = new Set(wanted.flatMap((w) => w.groups.flatMap((g) => g.items.map((i) => i.url))));
  for (const w of wanted) {
    w.groups = w.groups.map((g) => ({ ...g, items: g.items.filter((i) => !exclude.has(i.url)) })).filter((g) => g.items.length > 0);
  }

  const known = site.known ?? firstKnown(list);
  const onSite = Object.fromEntries(wanted.flatMap((w) => w.groups.flatMap((g) => g.items.map((i) => [i.url, i.label]))));
  const gone = Object.keys(known).filter((url) => !has(onSite, url));
  // Only what the site itself no longer has counts: a page this app leaves out is not a broken page.
  if (gone.filter((url) => !served.has(url)).length > Object.keys(known).length * MAX_REMOVED_SHARE) return { status: "refused" };

  const menus = () => ownNodes(list).filter(isMenu);
  const parentOf = (url: string) => menus().find((m) => m.children.some((c) => isPage(c) && c.url === url));
  const indexIn = (menu: MenuNode, url: string) => menu.children.findIndex((c) => isPage(c) && c.url === url);

  for (const { menu: section, groups } of wanted) {
    // A section the file does not have (an older list) is left out, not made.
    if (!section || !isMenu(section)) continue;
    for (const group of groups) {
      let previous: string | null = null;
      for (const [i, item] of group.items.entries()) {
        const parent = parentOf(item.url);
        if (parent) {
          const node = parent.children[indexIn(parent, item.url)];
          if (has(known, item.url) && node.label === known[item.url]) node.label = item.label;
          previous = item.url;
          continue;
        }
        // Known but not in the list: its link was changed in Settings.
        if (has(known, item.url)) continue;
        const name = new URL(item.url).pathname.split("/").filter(Boolean).pop() ?? "page";
        const node: PageNode = { id: freeId(list, name), label: item.label, type: "page", url: item.url, render: "auto" };
        const next = group.items.slice(i + 1).find((x) => parentOf(x.url))?.url;
        const beside = previous ?? next;
        if (beside !== undefined) {
          const home = parentOf(beside)!;
          home.children.splice(indexIn(home, beside) + (previous ? 1 : 0), 0, node);
        } else if (group.label === null) {
          section.children.push(node);
        } else {
          let home = section.children.filter(isMenu).find((m) => m.label === group.label);
          if (!home) {
            home = { id: freeId(list, `group-${name}`), label: group.label, type: "menu", children: [] };
            section.children.push(home);
          }
          home.children.push(node);
        }
        previous = item.url;
      }
    }
  }

  for (const url of gone) {
    const parent = parentOf(url);
    if (!parent) continue;
    parent.children.splice(indexIn(parent, url), 1);
    const section = wanted.map((w) => w.menu).find((m): m is MenuNode => !!m && isMenu(m) && m.children.includes(parent));
    if (section && parent.children.length === 0) section.children.splice(section.children.indexOf(parent), 1);
  }

  list.site = { ...site, known: onSite };
  return { status: "ok", list };
}
