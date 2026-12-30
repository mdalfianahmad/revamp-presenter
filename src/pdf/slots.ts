/** The PDF slots and their names, read from the resource tree (US-016-AC1). */
import { isMenu, type MenuNode, type PdfSlot, type ResourceNode } from "../config/schema";
import { fillMessage } from "../slides/strings";
import { PDF_STRINGS } from "./strings";

export const PDF_SLOTS: readonly PdfSlot[] = ["remind", "btb-zikir", "btb-dua", "hadrah-basaudan"];

function findSlotNode(menu: MenuNode, slot: PdfSlot): { node: ResourceNode; parent: MenuNode } | null {
  for (const child of menu.children) {
    if (child.type === "pdf" && (child as { slot?: string }).slot === slot) return { node: child, parent: menu };
    if (isMenu(child)) {
      const found = findSlotNode(child, slot);
      if (found) return found;
    }
  }
  return null;
}

/** "REMIND slides", "BTB pre-class zikir", ...; the slot id when no item uses the slot. */
export function slotLabel(root: MenuNode, slot: PdfSlot): string {
  const found = findSlotNode(root, slot);
  if (!found) return slot;
  const label = found.node.label;
  return fillMessage(PDF_STRINGS.slotLabel[slot], { label, lower: label.toLowerCase(), parent: found.parent.label });
}

/** A picked date as a local day, "3 Dec 2026". */
export function formatPicked(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return fillMessage(PDF_STRINGS.date, { d: d.getDate(), month: PDF_STRINGS.months[d.getMonth()], y: d.getFullYear() });
}
