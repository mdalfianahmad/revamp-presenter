/**
 * Bookmark controls (US-026). "Set bookmark" saves the first verse of the live Quran page (from
 * the host runtime) or, with nothing Quran live, the first verse visible in the host list. An
 * existing different bookmark is replaced only after one confirmation. "Resume from bookmark"
 * hands the verse to the view, which opens its juz scrolled to it.
 */
import { useState, type RefObject } from "react";
import { useConfigState, useConfigStore } from "../config/react";
import type { VerseRef } from "../config/schema";
import { usePresenting } from "../presenting/PresentingProvider";
import { useLiveFirstVerse } from "./live";
import type { QuranData } from "./loader";
import { fill, QURAN_STRINGS, verseRef } from "./strings";

const S = QURAN_STRINGS.bookmark;
const VERSE_ATTR = "data-verse";

/** The first verse whose box reaches below the top of the list's visible area. */
function firstVisible(list: HTMLElement | null): VerseRef | null {
  if (!list) return null;
  const top = list.getBoundingClientRect().top;
  for (const el of Array.from(list.querySelectorAll<HTMLElement>(`:scope > [${VERSE_ATTR}]`))) {
    if (el.getBoundingClientRect().bottom > top) {
      const [surah, ayah] = (el.getAttribute(VERSE_ATTR) ?? "").split(":").map(Number);
      if (Number.isInteger(surah) && Number.isInteger(ayah)) return { surah, ayah };
    }
  }
  return null;
}

const same = (a: VerseRef | null, b: VerseRef | null) => a?.surah === b?.surah && a?.ayah === b?.ayah;

export function BookmarkControls({ q, listRef, onResume }: { q: QuranData; listRef: RefObject<HTMLOListElement | null>; onResume: (ref: VerseRef) => void }) {
  const { config } = useConfigState();
  const store = useConfigStore();
  const { state } = usePresenting();
  const liveFirst = useLiveFirstVerse();
  const [pending, setPending] = useState<VerseRef | null>(null);
  const bookmark = config.quran.bookmark;
  const valid = bookmark && bookmark.surah >= 1 && bookmark.surah <= q.surahs.length && bookmark.ayah >= 1 && bookmark.ayah <= q.surahs[bookmark.surah - 1].ayas;

  const save = (ref: VerseRef) => {
    setPending(null);
    void store.update((d) => {
      d.quran.bookmark = { surah: ref.surah, ayah: ref.ayah };
    });
  };
  const set = () => {
    const quranLive = state.audience !== "idle" && state.live?.kind === "quran";
    const ref = (quranLive ? liveFirst : null) ?? firstVisible(listRef.current);
    if (!ref) return;
    if (bookmark && !same(bookmark, ref)) setPending(ref);
    else save(ref);
  };

  return (
    <div className="quran-view__bookmark" role="group" aria-label={S.label}>
      <span className="quran-view__bookmark-text" data-bookmark>
        {valid ? fill(S.shown, { ref: verseRef(bookmark) }) : S.none}
      </span>
      {pending && bookmark ? (
        <div role="alertdialog" aria-label={S.set} className="quran-view__confirm" data-bookmark-confirm>
          <span>{fill(S.confirm, { old: verseRef(bookmark), new: verseRef(pending) })}</span>
          <button type="button" className="button" onClick={() => save(pending)}>
            {S.replace}
          </button>
          <button type="button" className="button" onClick={() => setPending(null)}>
            {S.cancel}
          </button>
        </div>
      ) : (
        <button type="button" className="button" onClick={set}>
          {S.set}
        </button>
      )}
      <button type="button" className="button" disabled={!valid} onClick={() => valid && onResume(bookmark)}>
        {S.resume}
      </button>
    </div>
  );
}
