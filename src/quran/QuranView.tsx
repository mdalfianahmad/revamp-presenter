/**
 * The Quran view (US-019..US-024, US-026; design/Main.dc.html "quran" section with UI-D2, UI-D6,
 * UI-D9). Three modes: whole surah, juz, pick verses. Verses are shown exactly as stored: the
 * Arabic right-to-left in the bundled Arabic font, the English under it, the reference beside
 * it. Surah names are the metadata's `tname` and `name`.
 *
 * "Send to screen" sends a copy (US-022-AC6, US-023-AC4). Sending a juz saves `quran.lastJuz`
 * (US-021-AC4); opening a surah saves `quran.lastSurah` (read by the rail Quran button).
 */
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../config/react";
import type { VerseRef } from "../config/schema";
import { detailFromError, userMessage } from "../log/errors";
import { useLogger } from "../log/react";
import { viewAttrs } from "../nav/attrs";
import type { NavEntry } from "../nav/model";
import { useNav } from "../nav/NavProvider";
import { usePresenting } from "../presenting/PresentingProvider";
import { SendToScreen } from "../presenting/SendToScreen";
import { SendUnavailable } from "../slides/SendUnavailable";
import { splitBasmalah } from "./basmalah";
import { BookmarkControls } from "./BookmarkControls";
import { juzCount, juzOf, juzVerses } from "./juz";
import { loadQuranOnce, type QuranData, type Verse } from "./loader";
import { quranContent, type TextMode } from "./payload";
import { parseJuzInput, parseSurahInput, parseVerseRange, surahMatches } from "./refs";
import { fill, QURAN_STRINGS as S, verseRef } from "./strings";
import "./quran.css";

type Mode = "surah" | "juz" | "verses";
type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; q: QuranData };

/** Quick chips (US-020-AC5): the surahs read at the events. Their names come from the metadata. */
const CHIP_SURAHS = [36, 18, 67];

const failures = new WeakSet<Promise<QuranData>>();

function useQuranData(): Load {
  const bridge = useHostBridge();
  const logger = useLogger();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    let live = true;
    const p = loadQuranOnce(bridge);
    p.then(
      (q) => live && setLoad({ state: "ready", q }),
      (e: unknown) => {
        // One log line per failed load, however many times the view opens.
        const message = failures.has(p) ? null : logger.report("QURAN-DATA", detailFromError(e));
        failures.add(p);
        if (live) setLoad({ state: "error", message: message ?? userMessage("QURAN-DATA") });
      },
    );
    return () => {
      live = false;
    };
  }, [bridge, logger]);
  return load;
}

export function QuranView() {
  const nav = useNav();
  const load = useQuranData();
  const entry = nav.current;
  return (
    <section className="quran-view" {...viewAttrs(entry)} data-quran-state={load.state}>
      {load.state === "loading" && <p className="quran-view__note">{S.loading}</p>}
      {load.state === "error" && (
        <>
          <p role="alert" className="quran-view__error">
            {load.message}
          </p>
          <div className="quran-view__footer">
            <SendUnavailable />
          </div>
        </>
      )}
      {load.state === "ready" && <QuranBody key={JSON.stringify(entry.params ?? null) + (entry.nodeId ?? "")} q={load.q} entry={entry} />}
    </section>
  );
}

function initialMode(entry: NavEntry): Mode {
  return entry.params?.mode === "juz" ? "juz" : "surah";
}

function QuranBody({ q, entry }: { q: QuranData; entry: NavEntry }) {
  const { config } = useConfigState();
  const store = useConfigStore();
  const presenting = usePresenting();
  const count = juzCount(q);
  const [mode, setMode] = useState<Mode>(() => initialMode(entry));
  const [surah, setSurah] = useState(() => {
    const n = Number(entry.params?.surah);
    return n >= 1 && n <= q.surahs.length ? n : 1;
  });
  const [juz, setJuz] = useState(() => {
    const n = Number(entry.params?.juz ?? config.quran.lastJuz);
    return n >= 1 && n <= count ? n : 1;
  });
  const [ticks, setTicks] = useState<Set<number>>(() => new Set());
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [startAt, setStartAt] = useState<VerseRef | null>(null);
  const [scrollTo, setScrollTo] = useState<VerseRef | null>(null);
  const textMode: TextMode = config.quran.textMode;
  const listRef = useRef<HTMLOListElement>(null);

  // The rail Quran button opens the last surah opened here (session 2 reads `quran.lastSurah`).
  useEffect(() => {
    if (mode === "juz" || config.quran.lastSurah === surah) return;
    void store.update((d) => {
      d.quran.lastSurah = surah;
    });
  }, [mode, surah, config.quran.lastSurah, store]);

  const verses: Verse[] = useMemo(() => (mode === "juz" ? juzVerses(q, juz) : q.bySurah[surah - 1]), [q, mode, juz, surah]);

  useEffect(() => {
    if (!scrollTo) return;
    const el = listRef.current?.querySelector(`[data-verse="${verseRef(scrollTo)}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === "function") (el as HTMLElement).scrollIntoView({ block: "start" });
    setScrollTo(null);
  }, [scrollTo, verses]);

  const reset = () => {
    setInput("");
    setError(null);
    setStartAt(null);
  };
  const loadSurah = (n: number) => {
    setSurah(n);
    setTicks(new Set());
    reset();
  };
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    if (m === "juz") {
      const last = config.quran.lastJuz;
      setJuz(last >= 1 && last <= count ? last : 1);
    }
    setTicks(new Set());
    reset();
  };

  const apply = () => {
    if (mode === "surah") {
      const r = parseSurahInput(input, q.surahs);
      if (r.ok) loadSurah(r.value);
      else setError(r.message);
    } else if (mode === "juz") {
      const r = parseJuzInput(input, count);
      if (r.ok) {
        setJuz(r.value);
        reset();
      } else setError(r.message);
    } else {
      const r = parseVerseRange(input, q.surahs);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      const next = new Set<number>();
      for (let a = r.value.from; a <= r.value.to; a++) next.add(a);
      setSurah(r.value.surah);
      setTicks(next);
      reset();
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      apply();
    }
  };

  const toggle = (ayah: number) =>
    setTicks((prev) => {
      const next = new Set(prev);
      if (next.has(ayah)) next.delete(ayah);
      else next.add(ayah);
      return next;
    });

  const meta = q.surahs[surah - 1];
  const picked = mode === "verses" ? verses.filter((v) => ticks.has(v.ayah)) : verses;
  const matches = mode === "surah" ? surahMatches(input, q.surahs) : [];

  const title = () => {
    if (mode === "juz") return fill(S.titleJuz, { n: juz });
    if (mode === "surah") return fill(S.titleSurah, { tname: meta.tname, n: surah });
    const first = picked[0];
    const last = picked[picked.length - 1];
    const range = first.ayah === last.ayah ? verseRef(first) : `${verseRef(first)}${S.rangeDash}${last.ayah}`;
    return fill(S.titleVerses, { tname: meta.tname, range });
  };
  const content = () => {
    if (mode === "juz" && presenting.screenAvailable) {
      // Sending a juz remembers it (US-021-AC4); only viewing it does not.
      void store.update((d) => {
        d.quran.lastJuz = juz;
      });
    }
    return quranContent(q, picked, textMode, title(), startAt ?? undefined);
  };

  const resume = (bookmark: VerseRef) => {
    const n = juzOf(q, bookmark);
    if (n === 0) return;
    setMode("juz");
    setJuz(n);
    setTicks(new Set());
    setInput("");
    setError(null);
    setStartAt(bookmark);
    setScrollTo(bookmark);
  };

  const selection =
    mode === "surah"
      ? fill(S.footerSurah, { tname: meta.tname, n: surah })
      : mode === "juz"
        ? fill(S.footerJuz, { n: juz })
        : fill(picked.length === 1 ? S.selected.one : S.selected.many, { n: picked.length });

  return (
    <>
      <div className="quran-view__bar">
        <div role="group" aria-label={S.modesLabel} className="quran-view__group">
          {(["surah", "juz", "verses"] as const).map((m) => (
            <button key={m} type="button" className="quran-view__toggle" aria-pressed={mode === m} onClick={() => switchMode(m)}>
              {S.modes[m]}
            </button>
          ))}
        </div>
        <div role="group" aria-label={S.textModesLabel} className="quran-view__group">
          {(["ar", "ar+tr"] as const).map((t) => (
            <button
              key={t}
              type="button"
              className="quran-view__toggle"
              aria-pressed={textMode === t}
              onClick={() => {
                if (textMode !== t) void store.update((d) => (d.quran.textMode = t));
              }}
            >
              {S.textModes[t]}
            </button>
          ))}
        </div>
        {textMode === "ar+tr" && (
          <span className="quran-view__translation" data-translation-label>
            {S.translation}
          </span>
        )}
      </div>
      <div className="quran-view__inputs">
        <label htmlFor="quran-input" className="quran-view__label">
          {S.inputLabel[mode]}
        </label>
        <input
          id="quran-input"
          className="quran-view__input"
          data-quran-input
          value={input}
          placeholder={S.inputHint[mode]}
          autoComplete="off"
          onChange={(e) => {
            setInput(e.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
        />
        {mode !== "juz" && (
          <div className="quran-view__chips" data-quran-chips role="group" aria-label={S.chipsLabel}>
            {CHIP_SURAHS.map((n) => (
              <button key={n} type="button" className="quran-view__chip" aria-pressed={surah === n} onClick={() => loadSurah(n)}>
                {`${q.surahs[n - 1].tname} ${n}`}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="quran-view__inline-error" data-inline-error role="alert">
            {error}
          </p>
        )}
      </div>
      {matches.length > 0 && (
        <div className="quran-view__matches" data-surah-matches role="group" aria-label={S.matchesLabel}>
          {matches.map((s) => (
            <button key={s.index} type="button" className="quran-view__chip" onClick={() => loadSurah(s.index)}>
              {`${s.tname} ${s.index}`}
            </button>
          ))}
        </div>
      )}
      <h1 className="quran-view__title" data-quran-title>
        {mode === "juz" ? (
          fill(S.titleJuz, { n: juz })
        ) : (
          <>
            <span data-surah-tname>{meta.tname}</span>
            <span className="quran-view__arabic-name" data-surah-name lang="ar" dir="rtl">
              {meta.name}
            </span>
          </>
        )}
      </h1>
      <ol className="quran-view__list" data-verse-list ref={listRef}>
        {verses.map((v) => (
          <Fragment key={verseRef(v)}>
            {mode === "juz" && v.ayah === 1 && (
              <li className="quran-view__heading" data-surah-heading={v.surah}>
                <span>{q.surahs[v.surah - 1].tname}</span>
                <span className="quran-view__arabic-name" lang="ar" dir="rtl">
                  {q.surahs[v.surah - 1].name}
                </span>
              </li>
            )}
            <VerseRow v={v} textMode={textMode} pick={mode === "verses"} ticked={ticks.has(v.ayah)} onToggle={() => toggle(v.ayah)} />
          </Fragment>
        ))}
      </ol>
      <div className="quran-view__footer" data-quran-footer>
        <span className="quran-view__selection" data-selection-label>
          {selection}
        </span>
        <BookmarkControls q={q} listRef={listRef} onResume={resume} />
        <span className="quran-view__spacer" />
        {picked.length > 0 ? <SendToScreen content={content} /> : <SendUnavailable />}
      </div>
    </>
  );
}

function VerseRow({ v, textMode, pick, ticked, onToggle }: { v: Verse; textMode: TextMode; pick: boolean; ticked: boolean; onToggle: () => void }) {
  const ref = verseRef(v);
  const split = splitBasmalah(v);
  return (
    <li className="quran-view__verse" data-verse={ref} data-ticked={pick ? ticked : undefined}>
      {pick && <input type="checkbox" className="quran-view__check" aria-label={fill(S.select, { ref })} checked={ticked} onChange={onToggle} />}
      <div className="quran-view__verse-body">
        {split && (
          <p className="quran-view__basmalah" data-part="basmalah" lang="ar" dir="rtl">
            {split.basmalah}
          </p>
        )}
        <div className="quran-view__verse-row">
          <span className="quran-view__ref" data-ref>
            {ref}
          </span>
          <p className="quran-view__ar" data-part="arabic" lang="ar" dir="rtl">
            {split ? split.rest : v.arabic}
          </p>
        </div>
        {textMode === "ar+tr" && (
          <p className="quran-view__tr" data-part="translation" lang="en" dir="ltr">
            {v.translation}
          </p>
        )}
      </div>
    </li>
  );
}
