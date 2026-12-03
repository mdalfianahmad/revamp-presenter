/** Bookmark controls (US-026). Stub. */
import type { RefObject } from "react";
import type { VerseRef } from "../config/schema";
import type { QuranData } from "./loader";

export function BookmarkControls(_props: { q: QuranData; listRef: RefObject<HTMLOListElement | null>; onResume: (ref: VerseRef) => void }) {
  return null;
}
