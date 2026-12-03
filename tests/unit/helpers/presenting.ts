// Fixture payloads for the five content kinds and fixture presenting states (fixed values only).
import type { AudienceView, LiveContent, PresentingState } from "../../../src/presenting/types";

/** A tiny valid PNG (1x1, red) as a data URL; tests that need real pixels build their own. */
export const PNG_1X1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==";

/** Arabic as stored, with a double space and a trailing space that must survive (PRD "Text rule"). */
export const ARABIC_AS_STORED = "بِسْمِ ٱللَّهِ  ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ";

export const FIXTURES = {
  slides: {
    kind: "slides",
    title: "Fixture slides",
    payload: { images: ["https://fixture.test/s1.png", "https://fixture.test/s2.png", "https://fixture.test/s3.png"], index: 0 },
  },
  pdf: {
    kind: "pdf",
    title: "Fixture PDF",
    payload: { slot: "remind", pageCount: 3, page: 1, pages: ["https://fixture.test/p1.png", "https://fixture.test/p2.png", "https://fixture.test/p3.png"] },
  },
  text: {
    kind: "text",
    title: "Fixture text",
    payload: { html: `<h2>Doa</h2><p dir="rtl" lang="ar">${ARABIC_AS_STORED}</p><p>O Allah, benefit me.</p>`, zoom: 160, scroll: 0 },
  },
  quran: {
    kind: "quran",
    title: "Fixture Quran",
    payload: {
      verses: [
        { surah: 67, ayah: 1, arabic: "تَبَـٰرَكَ ٱلَّذِى بِيَدِهِ ٱلْمُلْكُ", translation: "Blessed is He in whose hand is dominion" },
        { surah: 67, ayah: 2, arabic: "ٱلَّذِى خَلَقَ ٱلْمَوْتَ وَٱلْحَيَوٰةَ", translation: "who created death and life" },
      ],
      textMode: "ar+tr",
      scale: 100,
      page: 0,
      pageCount: 2,
    },
  },
  image: { kind: "image", title: "Fixture screenshot", payload: { png: PNG_1X1 } },
} as const satisfies Record<string, LiveContent>;

export type FixtureKind = keyof typeof FIXTURES;
export const KINDS: FixtureKind[] = ["slides", "pdf", "text", "quran", "image"];

/** A fresh deep copy of a fixture (tests may mutate it). */
export function fixture(kind: FixtureKind): LiveContent {
  return structuredClone(FIXTURES[kind]) as LiveContent;
}

export const IDLE: PresentingState = { audience: "idle", live: null, keyboard: "on" };

export function liveState(kind: FixtureKind, audience: "live" | "black" = "live"): PresentingState {
  return { audience, live: fixture(kind), keyboard: "on" };
}

export function view(state: PresentingState, idleScreen: AudienceView["idleScreen"] = "revamp"): AudienceView {
  return { ...structuredClone(state), idleScreen };
}
