/**
 * The first verse of the live Quran page, as the host runtime last placed it (null when nothing
 * Quran is live). "Set bookmark" reads it (US-026-AC1).
 */
import { useSyncExternalStore } from "react";
import type { VerseRef } from "../config/schema";

let current: VerseRef | null = null;
const listeners = new Set<() => void>();

export function setLiveFirstVerse(ref: VerseRef | null): void {
  if (current?.surah === ref?.surah && current?.ayah === ref?.ayah) return;
  current = ref ? { surah: ref.surah, ayah: ref.ayah } : null;
  for (const l of listeners) l();
}

export function getLiveFirstVerse(): VerseRef | null {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLiveFirstVerse(): VerseRef | null {
  return useSyncExternalStore(subscribe, getLiveFirstVerse, getLiveFirstVerse);
}
