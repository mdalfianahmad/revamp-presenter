/**
 * Extension points of the host shell. Session 3 registers the live status dot and the audience
 * preview (top bar) and the Present, Black and Screenshot rail buttons; session 8 the
 * Screenshot one; session 14 the live preview panel beside the view. Until then they are empty
 * or inert placeholders.
 */
import { createElement, type ComponentType, type ReactNode } from "react";

export type SlotName = "status" | "preview" | "railPresent" | "railBlack" | "railScreenshot" | "livePanel";

const slots = new Map<SlotName, ComponentType>();

/** Register the component that fills a slot. The last registration wins. */
export function registerSlot(name: SlotName, component: ComponentType): void {
  slots.set(name, component);
}

export function getSlot(name: SlotName): ComponentType | undefined {
  return slots.get(name);
}

/** Renders what is registered for `name`, or `fallback` when nothing is. */
export function SlotOutlet({ name, fallback = null }: { name: SlotName; fallback?: ReactNode }) {
  const component = slots.get(name);
  return component ? createElement(component) : <>{fallback}</>;
}
