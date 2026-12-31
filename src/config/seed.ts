/**
 * THE seed. The only source file that contains a seeded resource URL (US-041-AC8: a repo test
 * searches `src/` for these strings outside this file). Seed shape: PRD "Shared contracts",
 * "Seed tree"; item labels from design/Main.dc.html.
 *
 * Everything here is data that the maintainer can change in Settings, so a wrong URL is fixed
 * without a rebuild.
 */
import type { AppConfig, MenuNode, PageNode, QuranNode, RailEntry, ResourceNode, ResourceSite, SlideSectionRecord } from "./schema";
import { defaultRemote } from "../settings/cards/tablets/rules";

/** The newest `configVersion` this app writes and understands. */
export const CONFIG_VERSION = 7;

/**
 * Session 23: the host of the frame sunnah.com's bot check ("verifying you are not a bot",
 * Cloudflare) runs in. The Sunnah surface's navigation filter is asked about frames too, so
 * without this host in `sunnah.allowedHosts` the check never finishes and search never loads.
 * Seeded, and added to existing files by the version 2 to 3 step (`migrate.ts`).
 */
export const SUNNAH_CHECK_HOST = "challenges.cloudflare.com";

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

/**
 * Session 19 (Alfian, 5 December 2026: "include ONLY the resources inside dua & azkar, and islamic
 * seasons"): the Resources list the rail entry opens. Sections, subgroups, labels and links are the
 * site's own (https://www.revamp.sg/resources, 5 December 2026), in site order. Every item is a page
 * with `render: auto`, like the itinerary pages. A menu inside a list is shown as a heading.
 *
 * Session 22 (Alfian, 5 December 2026: "Add mawlid diyaul lami to resources, remove the memorisation
 * excercises from resources"): the two Interactive Learning Guides are removed. The Mawlid section
 * added then left again on 31 December 2026 (US-064-AC4): it has its own rail entry.
 */
export const RESOURCES_LIST_ID = "resources";

const group = (id: string, label: string, children: ResourceNode[]): MenuNode => ({ id, label, type: "menu", children });
const resource = (label: string, slug: string): PageNode => page(`res-${slug}`, label, slug);

/** US-060: the website page the Resources list follows, and which of its categories. */
export function resourcesSite(): ResourceSite {
  return {
    url: `${SITE}/resources`,
    sections: [
      { category: "dua", id: "res-dua-azkar" },
      { category: "calendar", id: "res-seasons" },
    ],
    // Session 22: Alfian removed the memorisation exercises from the list.
    exclude: [`${SITE}/alfatihah-memorisation`, `${SITE}/tahiyyat-memorisation`],
  };
}

export const QASIDAH_LIST_ID = "qasidah-site";
export const RAMADAN_LIST_ID = "res-ramadan-qasaid";
export const RAMADAN_INTENTIONS_ID = "res-ramadan-intentions";
/** The section of Resources with the seasons, and its Ramadan group. */
export const SEASONS_SECTION_ID = "res-seasons";
export const RAMADAN_GROUP_ID = "res-ramadan";

/**
 * US-061: the website's qasidahs that the bundled PDF already has (its spelling can differ), so they
 * are not listed twice. A release whose PDF gains one adds it here; installed laptops then drop it
 * at their next read (`src/resources/merge.ts` reads this list too, not only the saved copy).
 */
const IN_BUNDLED_PDF = [
  "alaika-bi-taqwallah", "al-kholiq", "al-madad", "ala-yallah-bi-nazroh", "alhamdulillah-wa-shukrulillah",
  "allah-aghisna", "annabi-sollu-alaih", "assalamu-alaika", "assalamu-alaika-zainal-anbiya", "atainaka",
  "bushro-lana", "ishfa-lana", "kekasih-kita-nabi-muhammad", "law-kana-baynana", "man-ana-lawlakum",
  "mawlana-ya-mawlana", "medley-mawla-ya-solli", "medley-tabassam", "qad-kafani", "qad-kafani-allahu-allahu-allah",
  "qad-kafani-shay-lillah-ya-shaykh-abdullah", "qad-tammamallah", "qamarun", "muhammadiyyah", "qul-ya-azim",
  "rahman-ya-rahman", "rahmatun-lil-alamin", "robbi-kholaq-toha-min-nur", "solawat-badriyah",
  "solatun-bissalamil-mubin", "solatun-wa-taslimun", "sollu-ala-nuri-ahmad", "tola-al-badru-alaina",
  "tholama-ashku-ghoromi", "ya-alimal-hal", "ya-arhamar-rohimin", "ya-badrotim", "ya-hanana", "ya-imamar-rusli",
  "ya-rabbanaqbalna-fi-laylatil-ghufron", "ya-robbi-bil-mustofa", "ya-toybah",
];

/** US-061 (Alfian, 31 December 2026): the website's qasidahs the bundled PDF lacks; shown in the Qasidah view. */
export function qasidahSiteList(): MenuNode {
  return {
    id: QASIDAH_LIST_ID,
    label: "Qasidahs from the website",
    type: "menu",
    layout: "list",
    site: {
      url: `${SITE}/qasaid`,
      format: "links",
      idPrefix: "qas",
      sections: [{ category: "links", id: QASIDAH_LIST_ID }],
      exclude: [`${SITE}/ramadhan-qasaid`, ...IN_BUNDLED_PDF.map((slug) => `${SITE}/qasidah-${slug}`)],
    },
    children: [
      page("qas-qasidah-al-itiraf", "Al-I‘tiraf", "qasidah-al-itiraf"),
      page("qas-qasidah-layalil-qadri", "Layalil Qadri ‘Udi Fi Su’udi", "qasidah-layalil-qadri"),
      page("qas-qasidah-marhaban-ya-shahra-ramadan", "Marhaban Ya Shahra Ramadan", "qasidah-marhaban-ya-shahra-ramadan"),
      page("qas-muwadda-tarim", "Muwadda’ Muwadda’ Ya Ramadan (Tarim version)", "muwadda-tarim"),
      page("qas-muwadda-sg", "Muwadda’ Muwadda’ Ya Ramadan (Singapore version)", "muwadda-sg"),
      page("qas-qasidah-ya-tawwab-tub-alayna", "Ya Tawwab Tub ‘Alayna", "qasidah-ya-tawwab-tub-alayna"),
      page("qas-qasidah-yallah-lana-bil-qabul", "Yallah Lana Bil Qabul", "qasidah-yallah-lana-bil-qabul"),
    ],
  };
}

/** US-062-AC4 (Alfian, 31 December 2026): the intentions on the website's Ramadan Gems page. */
export function ramadanIntentionsList(): MenuNode {
  return {
    id: RAMADAN_INTENTIONS_ID,
    label: "Intentions for Ramaḍān",
    type: "menu",
    site: {
      url: `${SITE}/ramadan-gems`,
      format: "headings",
      idPrefix: "int",
      sections: [{ category: "Intentions", id: RAMADAN_INTENTIONS_ID }],
      exclude: [],
    },
    children: [
      page("int-ramadan-intentions-habib-abu-bakar", "The Intentions for Ramadan by Habib Abu Bakar Al-Adni", "ramadan-intentions-habib-abu-bakar"),
      page("int-ramadan-intentions-habib-umar", "The Intentions for Ramadan by Habib Umar Bin Hafiz", "ramadan-intentions-habib-umar"),
      page("int-ramadan-intentions-habib-ali", "The Intentions for Ramadan by Habib Ali Al-Jifri", "ramadan-intentions-habib-ali"),
      page("int-intentions-after-ramadan", "The Intentions for After Ramadan by Habib Umar Bin Hafiz", "intentions-after-ramadan"),
    ],
  };
}

/** US-062 (Alfian, 31 December 2026): the website's Ramadan qasidahs, a group of the Resources list. */
export function ramadanQasidahList(): MenuNode {
  return {
    id: RAMADAN_LIST_ID,
    label: "Qasidahs for Ramaḍān",
    type: "menu",
    site: {
      url: `${SITE}/ramadhan-qasaid`,
      format: "links",
      idPrefix: "ram",
      sections: [{ category: "links", id: RAMADAN_LIST_ID }],
      exclude: [],
    },
    children: [
      page("ram-qasidah-marhaban-ya-shahra-ramadan", "Marhaban Ya Shahra Ramadan", "qasidah-marhaban-ya-shahra-ramadan"),
      page("ram-qasidah-ya-tawwab-tub-alayna", "Ya Tawwab Tub ‘Alayna", "qasidah-ya-tawwab-tub-alayna"),
      page("ram-qasidah-yallah-lana-bil-qabul", "Yallah Lana Bil Qabul", "qasidah-yallah-lana-bil-qabul"),
      page("ram-qasidah-mawlana-ya-mawlana", "Mawlana Mawlana", "qasidah-mawlana-ya-mawlana"),
      page("ram-qasidah-layalil-qadri", "Layalil Qadri ‘Udi Fi Su‘udi", "qasidah-layalil-qadri"),
      page("ram-qasidah-ya-rabbanaqbalna-fi-laylatil-ghufron", "Ya Rabbanaqbalna Fi Laylatil Ghufron", "qasidah-ya-rabbanaqbalna-fi-laylatil-ghufron"),
      page("ram-muwadda-tarim", "Muwadda’ Muwadda’ Ya Ramadan (Tarim version)", "muwadda-tarim"),
      page("ram-muwadda-sg", "Muwadda’ Muwadda’ Ya Ramadan (Singapore version)", "muwadda-sg"),
    ],
  };
}

export const MAWLID_MENU_ID = "mawlid";

export const MADAIH_ID = "mawlid-madaih";

/** US-058-AC7 (Alfian, 31 December 2026): the Ramadan praises, a page the site's Resources page does not link. */
export function madaihPage(): PageNode {
  return page(MADAIH_ID, "Madā'iḥ Ramaḍāniyyah", "madaih");
}

/** US-058 (Alfian, 30 December 2026): the hub the Mawlid rail entry opens. */
export function mawlidMenu(): MenuNode {
  return {
    id: MAWLID_MENU_ID,
    label: "Mawlid",
    type: "menu",
    layout: "hub",
    children: [
      page("mawlid-dhiya", "Dhiya ul Lami", "ad-diya-ul-lami"),
      { id: "mawlid-hadrah", label: "Hadrah Basaudan", type: "pdf", slot: "hadrah-basaudan" },
      madaihPage(),
    ],
  };
}

/** The rail entries below Sunnah, in order. */
export function railEntries(): RailEntry[] {
  return [
    { view: "resources", label: "Resources" },
    { view: "qasidah", label: "Qasidah" },
    { view: "mawlid", label: "Mawlid" },
    { view: "pdfs", label: "PDFs" },
  ];
}

function resourcesList(): MenuNode {
  return {
    id: RESOURCES_LIST_ID,
    label: "Resources",
    type: "menu",
    layout: "list",
    site: resourcesSite(),
    children: [
      group("res-dua-azkar", "Du'ā` & Ażkār", [
        group("res-dua", "Du'ā`", [
          resource("Du'ā` after ażān", "doa-after-azan"),
          resource("Du'ā` after Reciting Qur`ān", "doa-after-reciting-quran"),
          resource("Du'ā` after Sūrah al-Kahf", "doa-after-surah-al-kahf"),
          resource("Du'ā` after Sūrah al-Wāqi'ah", "doa-after-surah-al-waqiah"),
          resource("Du'ā` after Sūrah Yāsīn", "doa-after-surah-yasin"),
          resource("Du'ā` at the End of Gatherings", "doa-at-the-end-of-gatherings"),
          resource("Du'ā` before Studying", "doa-before-studying"),
          resource("Du'ā` Birrul Wālidaīn — Prayer of Filial Piety to Parents", "the-prayer-of-filial-piety-to-parents"),
          resource("Du'ā` of Memorisation", "doa-of-memorisation"),
          resource("Du'ā` Nāṣirī — Prayer of the Oppressed", "doa-nasiri"),
          resource("Du'ā` for Palestine #1 — Compilation of Ḥabīb 'Umar's", "doaforpalestine1"),
          resource("Du'ā` for Palestine #2 — Brief", "doaforpalestine2"),
          resource("Du'ā` for Palestine #3 — by Revamp.sg", "doaforpalestine3"),
          resource("Du'ā` for Qiyām Prayers", "doa-for-qiyam-prayers"),
          resource("Du'ā` upon Completing the Qur`ān — Khatamul Qur`ān", "doa-khatam-al-quran"),
          resource("Du'ā` Qunūt Nāzilah", "doa-qunut-nazilah"),
        ]),
        group("res-azkar-wird", "Ażkār & Wird", [
          resource("Ażkār before Iqāmah", "azkar-before-iqamah"),
          resource("Ażkār before Ṣubuḥ", "azkar-before-subuh"),
          resource("Wird Shaykh Abū Bakr Bin Sālim", "wird-shaykh-abu-bakr-bin-salim"),
        ]),
        group("res-intentions", "Intentions", [
          resource("Opening Intention for Gatherings", "opening-intention-for-gatherings"),
          resource("Opening Intention for Tadārus al-Qur`ān", "opening-intention-before-tadarus-al-quran"),
        ]),
        group("res-istighfar", "Istighfār", [
          resource("Sayyidul Istighfār", "sayyidul-istighfar"),
          resource("The Rajab Istighfār", "the-rajab-istighfar"),
        ]),
        group("res-guides", "Other Recitations & Guides", [
          resource("Itinerary during REad — Tadārus", "read-itinerary"),
          resource("Tahlīl", "tahlil"),
        ]),
      ]),
      group(SEASONS_SECTION_ID, "Islamic Seasons", [
        group("res-muharram", "Muḥarram", [
          resource("Du'ā` at the Beginning of the New Year", "doa-at-the-beginning-of-the-new-year"),
          resource("Du'ā` at the End of the Year", "doa-at-the-end-of-the-year"),
        ]),
        group("res-shaban", "Sha'bān", [
          resource("Du'ā` of Niṣfu Sha'bān", "doa-of-nisfu-shaban"),
        ]),
        group(RAMADAN_GROUP_ID, "Ramaḍān", [
          resource("Ramaḍān Gems", "ramadan-gems"),
          ramadanIntentionsList(),
          ramadanQasidahList(),
        ]),
        group("res-zulhijjah", "Żulḥijjah", [
          resource("Ażkār for the First Ten Days of Żulḥijjah", "azkar-for-the-first-ten-days-of-zul-hijjah"),
          resource("Takbīr of Eid", "takbir-of-eid"),
        ]),
      ]),
    ],
  };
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
      resourcesList(),
      mawlidMenu(),
      qasidahSiteList(),
    ],
  };
}

/** Session 24: the Mawlid page (the Mawlid menu and RECHARGE both open it); its sections are seeded below. */
const MAWLID_URL = `${SITE}/ad-diya-ul-lami`;

/**
 * The Mawlid's sections: each label is the title printed on the slide it starts at, read from the
 * page's 130 slides on 11 December 2026 (slide 1 is the cover). If revamp.sg changes the deck,
 * these numbers change with it: edit `slides.sections` in the settings file, or this seed.
 */
function mawlidSections(): SlideSectionRecord[] {
  return [
    { label: "Opening Doa", slide: 2 },
    { label: "Muqaddimah", slide: 6 },
    { label: "Quranic Verses", slide: 20 },
    { label: "Fasal 1", slide: 23 },
    { label: "Fasal 2", slide: 39 },
    { label: "Fasal 3", slide: 53 },
    { label: "Fasal 4", slide: 67 },
    { label: "Mahallul Qiyam", slide: 84 },
    { label: "Closing Doa", slide: 107 },
  ];
}

/**
 * US-058-AC8: the madaih's parts: the slides that carry a coloured title, read from the page's 82
 * slides on 31 December 2026. They change with the deck, as above.
 */
function madaihSections(): SlideSectionRecord[] {
  return [
    { label: "Madā'iḥ", slide: 1 },
    { label: "Witriyyah", slide: 6 },
    { label: "Fazzāziyyah", slide: 55 },
    { label: "Qawāfī", slide: 64 },
    { label: "Yā Khoyro Man Dufinat", slide: 75 },
  ];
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
    pdf: { slots: {}, added: [] },
    sunnah: { url: "https://sunnah.com", hideSelectors: ["#nav-sticky", ".crumbs", "#sidePanel", ".sidePanelContainer", ".banner", "#banner", "#footer", "footer"], allowedHosts: ["sunnah.com", SUNNAH_CHECK_HOST] },
    updates: { checkOnStart: true },
    rail: { entries: railEntries() },
    qasidah: { added: [] },
    slides: { sections: { [MAWLID_URL]: mawlidSections(), [madaihPage().url]: madaihSections() } },
    remote: defaultRemote(),
  };
}
