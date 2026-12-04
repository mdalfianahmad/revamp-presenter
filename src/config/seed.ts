/**
 * THE seed. The only source file that contains a seeded resource URL (US-041-AC8: a repo test
 * searches `src/` for these strings outside this file). Seed shape: PRD "Shared contracts",
 * "Seed tree"; item labels from design/Main.dc.html.
 *
 * Everything here is data that the maintainer can change in Settings, so a wrong URL is fixed
 * without a rebuild.
 */
import type { AppConfig, MenuNode, PageNode, QuranNode, ResourceNode } from "./schema";

/** The newest `configVersion` this app writes and understands. */
export const CONFIG_VERSION = 2;

const SITE = "https://www.revamp.sg";

const slides = (id: string, label: string, slug: string): PageNode => ({
  id, label, type: "page", url: `${SITE}/${slug}`, render: "slides",
});
const page = (id: string, label: string, slug: string): PageNode => ({
  id, label, type: "page", url: `${SITE}/${slug}`, render: "auto",
});
const surah = (id: string, label: string, number: number): QuranNode => ({
  id, label, type: "quran", mode: "surah", surah: number,
});

/** The 11 itinerary items. Item 7 is the only difference between READ and NOR. */
function itinerary(prefix: string, seventh: ResourceNode): ResourceNode[] {
  return [
    page(`${prefix}-01`, "Opening intention and Surah Al-Fatihah", "opening-intention-before-tadarus-al-quran"),
    slides(`${prefix}-02`, "Azan and doa after Azan", "doa-after-azan"),
    surah(`${prefix}-03`, "Surah Yasin", 36),
    slides(`${prefix}-04`, "Doa after Surah Yasin", "doa-after-surah-yasin"),
    surah(`${prefix}-05`, "Surah Kahfi", 18),
    slides(`${prefix}-06`, "Doa after Surah Kahfi", "doa-after-surah-al-kahf"),
    seventh,
    slides(`${prefix}-08`, "Doa after reciting Quran", "doa-after-reciting-quran"),
    page(`${prefix}-09`, "Doa Sayyidul Istighfar 3x", "sayyidul-istighfar"),
    slides(`${prefix}-10`, "Doa for Palestine", "doaforpalestine2"),
    page(`${prefix}-11`, "Qasidah Rahman Ya Rahman", "qasidah-rahman-ya-rahman"),
  ];
}

export function seedResources(): MenuNode {
  return {
    id: "home",
    label: "Home",
    type: "menu",
    layout: "hub",
    children: [
      {
        id: "revamp",
        label: "REVAMP",
        type: "menu",
        programme: "revamp",
        layout: "hub",
        children: [
          {
            id: "read",
            label: "READ",
            type: "menu",
            programme: "revamp",
            layout: "list",
            children: itinerary("read", { id: "read-07", label: "1 Juz of the Quran", type: "quran", mode: "juz" }),
          },
          { id: "remind", label: "REMIND", type: "pdf", slot: "remind" },
          {
            id: "class",
            label: "CLASS",
            type: "menu",
            programme: "revamp",
            layout: "hub",
            children: [
              slides("class-before", "Doa before class", "doa-before-studying"),
              slides("class-after", "Doa after class", "doa-at-the-end-of-gatherings"),
            ],
          },
        ],
      },
      {
        id: "relite",
        label: "RELITE",
        type: "menu",
        programme: "relite",
        layout: "hub",
        children: [
          {
            id: "nor",
            label: "NOR",
            type: "menu",
            programme: "relite",
            layout: "list",
            children: itinerary("nor", surah("nor-07", "Surah Al-Mulk", 67)),
          },
          page("recharge", "RECHARGE", "ad-diya-ul-lami"),
        ],
      },
      {
        id: "btb",
        label: "BTB",
        type: "menu",
        programme: "btb",
        layout: "hub",
        children: [
          { id: "btb-zikir", label: "PRE-CLASS ZIKIR", type: "pdf", slot: "btb-zikir" },
          { id: "btb-dua", label: "POST-CLASS DUA", type: "pdf", slot: "btb-dua" },
        ],
      },
    ],
  };
}

/** Defaults for every key other areas read (PRD "Config file"). A fresh copy on every call. */
export function seedConfig(): AppConfig {
  return {
    configVersion: CONFIG_VERSION,
    resources: seedResources(),
    display: { target: "auto", fallbackWindow: true },
    idle: { screen: "revamp" },
    text: { defaultZoom: 160 },
    quran: { textMode: "ar+tr", lastJuz: 1, bookmark: null },
    pdf: { slots: {} },
    sunnah: { url: "https://sunnah.com", hideSelectors: ["#nav-sticky", ".crumbs", "#sidePanel", ".sidePanelContainer", ".banner", "#banner", "#footer", "footer"], allowedHosts: ["sunnah.com"] },
    updates: { checkOnStart: true },
    // Session 17 (Alfian, 4 December 2026). Hide selectors checked against the page fetched on
    // 4 December 2026 except the cookie banner, which Squarespace adds by script (NOTES.md).
    resourcesSite: {
      url: `${SITE}/resources`,
      hideSelectors: [".Header", ".Mobile", ".Footer", ".sqs-announcement-bar-dropzone", ".sqs-cookie-banner-v2"],
      allowedHosts: ["www.revamp.sg", "revamp.sg"],
    },
    rail: { entries: [{ view: "resources", label: "Resources" }, { view: "qasidah", label: "Qasidah" }] },
  };
}
