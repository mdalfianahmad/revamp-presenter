# Revamp Presenter Product Requirements Document

Version 0.2 (approved by Alfian, 3 December 2026). Source of truth: `claude/revamp-presenter-brief.md` v3 plus Alfian's decisions in the prep chat on 3 December 2026: public repo, update check on open, and build sessions that run without his input until the build point (see 9.5).

Amended 12 December 2026 (Alfian): area K, Tablet displays (US-050 to US-057), with the changes to 2.3, 8.1, 8.2, 8.5, 8.8, 8.9, 9.6, "Shared contracts" and US-028-AC8 marked in place.

Amended 13 December 2026 (Alfian): the double-tap half of US-052-AC12 moved to the `[manual]` US-052-AC15, marked in place.

Amended 13 December 2026 (Alfian, session 29 tablet fixes): US-051-AC8 and the "Shared contracts" limits line (a keep-alive every second instead of every 15 seconds); US-051-AC3 and the "Shared contracts" remote view line (slide image addresses in a `slides` view are served to tablets by the laptop); US-057-AC3 ("Show on screen" presents the QR code); marked in place.

Amended 24 December 2026 (session 33, owner report of tablets lagging with a 438-page PDF): the "Shared contracts" remote view line (an event may leave out text that did not change), marked in place. No criterion changed.

Amended 25 December 2026 (Alfian, session 34: live large, private view small after Send): US-032-AC2 changed, US-032-AC5 to US-032-AC8 added, marked in place.

Amended 30 December 2026 (Alfian, session 35): the rail loses Screenshot and gains Mawlid and PDFs (US-010-AC3, US-039-AC1, US-058, US-059); a fourth PDF slot (US-016-AC1); the Resources list follows revamp.sg (US-060); the "Shared contracts" that carry them, marked in place.

Amended 31 December 2026 (Alfian, session 38): qasidahs from the website (US-061), Ramadan qasidahs in Resources (US-062), the Website tab in Settings (US-063), the madaih in the Mawlid menu (US-058-AC1, AC7); the "Shared contracts" that carry them, marked in place.

Amended 14 December 2026 (Alfian: "get the remote update done for both windows and mac"): macOS installs updates in the app like Windows. US-046-AC7 changed, the `[manual]` US-046-AC8 added, and the macOS line of 8.6, marked in place.

Amended 31 December 2026 (Alfian, session 39): Resources and Settings in tabs (US-064, US-063-AC1, AC5), Mawlid out of Resources (US-064-AC4), a Ramadan tab with the website's intentions (US-062-AC4, AC5), sections for the madaih (US-058-AC8), space around the Quran and PDF views (US-049-AC5); the "Shared contracts" that carry them, marked in place.

How sessions read this file: read "Story index" and "Shared contracts" in section 10, then only the feature area named in the session brief. Do not read the whole file.

## 1. Product overview

### 1.1 Summary

The project is a desktop app for the person running the screen at Revamp, Relite and Bend the Bamboo (BTB) events. The host uses a laptop. The audience watches a second display. The app shows revamp.sg resources, slide PDFs, Quran verses and hadith on the second display without showing the website around them and without showing anything the host is browsing. The host browses privately and presses "Send to screen" on the one thing the audience should see.

### 1.2 What this app does not promise

- It is a single-user tool with no accounts. Anyone who can open the laptop can use it.
- Quran text works offline. revamp.sg pages work offline only after "Prepare for offline" has cached them. Hadith search always needs internet.
- The embedded sunnah.com view depends on that site's layout. If the site changes, the hidden parts may reappear on the host screen until the selectors in config are updated. The audience never sees the embedded site directly.
- The Windows installer is unsigned. Windows shows a SmartScreen warning on first run.
- Several behaviours can only be proven on real hardware (a second display, WebView2, the installed app). Those criteria are marked `[manual]` and are not counted as automated coverage.

## 2. Goals

### 2.1 Business goals

- One tool for all three programmes, so volunteers stop dragging browser windows between displays.
- Nothing hard-coded: every label, URL, surah number and CSS selector lives in config and is editable, so a change on revamp.sg or sunnah.com does not need a rebuild.
- Zero running cost: no server, no paid API, no signing certificate.

### 2.2 User goals

- Get from launch to the right content on the audience display in 3 clicks or fewer for any itinerary item.
- Never show menus, Settings, search results or private browsing to the audience.
- Switch between revamp.sg content, Quran and hadith without touching window management.
- Keep working when the venue Wi-Fi drops.

### 2.3 Non-goals

- No accounts, roles, sync or multi-user features. Tablet displays (area K) are read-only copies of the audience picture on the local network, not a multi-user feature (amended 12 December 2026, Alfian).
- No editing of Quran or translation text, and no generated Arabic or translation text anywhere.
- No second translation in v1 (only one with clear terms is available).
- No clean hadith card from the Sunnah.com API in v1 (the API has no search endpoint and no key exists).
- No live parsing of `/read-itinerary`.
- No adding, removing or reordering of menu and itinerary items through the Settings screen in v1. The tree is data in config, so it can still be changed by editing the config file.
- No start-with-Windows behaviour.
- No Linux build for users. Linux is used only by CI and build sessions.
- No audio or video playback.

## 3. User personas

### 3.1 Key user types

- Host: the volunteer operating the laptop during an event.
- Audience: people watching the second display. They never interact with the app.
- Maintainer: Alfian. Installs the app, edits Settings, publishes updates.

### 3.2 Basic persona details

- Host: comfortable with a laptop and a projector, not technical, working in a dim room under time pressure. Needs large targets and no surprises on the big screen.
- Maintainer: above-average technical skill, new to Claude Code, GitHub and the terminal. Develops and tests on macOS, has no Windows PC, tests the Windows build on a borrowed or event laptop.

### 3.3 Role-based access

There is one human role and no login. The internal boundary that matters is between three web surfaces:

| Surface | Content | May call app commands |
|---|---|---|
| Host window | The app's own UI | Yes, all |
| Audience window | The app's own display page | Read-only: receives state, sends nothing that changes it |
| Sunnah view | Remote site sunnah.com | No. No app API is exposed to it |

Fetched revamp.sg HTML is treated as untrusted data and sanitised before it is rendered in the host or audience window.

## 4. Functional requirements

Priorities: P0 = needed for the first event use, P1 = needed for v1 release, P2 = can follow.

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Two-window shell: host window and audience window | P0 |
| FR-02 | Navigation tree: Home, programme hubs, CLASS submenu, READ and NOR itineraries, seeded from config | P0 |
| FR-03 | revamp.sg page rendering: slides when present, otherwise enlarged text; no site chrome | P0 |
| FR-04 | Slide PDFs for REMIND, BTB pre-class zikir, BTB post-class dua | P0 |
| FR-05 | Quran view from bundled files: whole surah, juz, pick verses; Arabic only or Arabic plus translation | P0 |
| FR-06 | Presenting model: explicit "Send to screen", live control bar, Black, Stop | P0 |
| FR-07 | Presenting keyboard with on/off toggle | P0 |
| FR-08 | Display detection, borderless fullscreen audience window, big-window fallback, re-detection | P0 |
| FR-09 | Settings with persistent, validated, editable resource list | P0 |
| FR-10 | Embedded sunnah.com on the host side with the site chrome hidden | P1 |
| FR-11 | Screenshot of a selected area: Present, Copy, Cancel | P1 |
| FR-12 | "Prepare for offline" cache for revamp.sg pages and slide images | P1 |
| FR-13 | Juz memory and one bookmark | P1 |
| FR-14 | Tanzil credit, link and bundled notice | P0 |
| FR-15 | Update check when the app opens, with install on request | P1 |
| FR-16 | Windows installer built by CI; macOS build for development | P0 |
| FR-17 | Log file and diagnosable error messages | P1 |

## 5. User experience

### 5.1 Entry points

- Start menu or desktop shortcut on Windows. Dock or Applications on macOS.
- The app opens on Home. If a second display is connected, the audience window opens on it showing the idle screen.

### 5.2 Core experience

1. Host clicks a programme logo on Home, then a hub item, then an itinerary item.
2. The content opens in the host window only.
3. Host presses "Send to screen". The audience display shows that content on black.
4. A control bar appears at the top of the host window. It drives the live content.
5. Host may open anything else privately. The audience display does not change until "Send to screen" is pressed on the new content.
6. Black blanks the audience display. Stop ends the presentation and returns the audience display to the idle screen.

### 5.3 Advanced features

- Pick verses mode with a checkbox per verse.
- Juz memory and a bookmark to resume a reading across weeks.
- Screenshot of any area of the hadith view (amended 30 December 2026, Alfian).
- "Prepare for offline" before travelling to a venue.
- In-app update notice.

### 5.4 UI/UX highlights

The visual spec is the signed-off design at https://claude.ai/artifact/MDRnjFrFe2kTNFSH6JkAyK (artboards "Main" 1280×800 and "Audience" 1280×720). A copy of both artboard sources is kept in `design/`. Build to that design except for the deltas below. Do not redesign anything else.

Deltas from the brief (section 10):

| ID | Delta |
|---|---|
| UI-D1 | Home: the 3 coloured programme tiles become 3 logo buttons styled like app icons (rounded-square tile, logo inside with padding, programme name under it), with hover, press and keyboard-focus states. |
| UI-D2 | A "Send to screen" button on every content view: slides, page text, Quran, Sunnah, PDF. It replaces "Present surah / Present juz / Present selected" and "Present this hadith". |
| UI-D3 | A live control bar at the top of the host window while live: previous, next, scroll up, scroll down, zoom out, zoom in, Black, Stop, and the presenting-keyboard on/off toggle. |
| UI-D4 | Settings: "Resource links" becomes a scrollable list of every label and URL in the resource tree. A "Prepare for offline" button is added. |
| UI-D5 | Sunnah view: the embedded sunnah.com (search bar and results only) replaces the clean card, the search input and the collection hint text. |
| UI-D6 | Quran view: bookmark control ("Set bookmark", "Resume from bookmark"). |
| UI-D7 | The idle screen and the rail logo use the real logo files in `assets/logos/`. |

Deltas that follow from decisions made after the design was signed off:

| ID | Delta | Cause |
|---|---|---|
| UI-D8 | Rail button "Quran.com" is labelled "Quran". Itinerary tag "Quran.com" is "Quran". Rail button "Sunnah.com" is labelled "Sunnah". | Bundled Quran text; brief section 6 |
| UI-D9 | The translation dropdown becomes fixed text "Saheeh International". | Open item O3: one translation |
| UI-D10 | Settings gains an "About" card: app version, "Check for updates", update setting, Tanzil credit and link, translation credit, "Open log folder". | Brief section 12; update request |
| UI-D11 | A one-line update banner at the top of the host window when an update is available. | Update request |
| UI-D12 | Settings "Resource links" drops the "READ / NOR itinerary" URL row. | Itinerary is a fixed list, not parsed live |
| UI-D13 | The helper text "Present sends slides only" under the slides is removed. | Replaced by UI-D2 |

## 6. Narrative

It is Thursday night and Alfian is setting up for READ. He plugs the projector into the laptop and opens the app; the hall screen shows the Revamp logo and nothing else. He clicks the Revamp logo, READ, then "Surah Yasin", checks that Arabic with translation is selected, and presses "Send to screen". The first verses fill the hall screen and a control bar appears on his laptop. He pages with the arrow keys while the group recites. Halfway through, someone asks about a hadith, so he opens Sunnah on his laptop, searches, and reads it quietly; the hall screen still shows Yasin. When the surah ends he opens the doa slides and presses "Send to screen" again. The Wi-Fi dropped ten minutes ago and nobody noticed, because he pressed "Prepare for offline" at home.

## 7. Success metrics

### 7.1 User-centric metrics

- Any itinerary item reaches the audience display in 3 clicks or fewer from Home, plus "Send to screen".
- Zero cases in a full READ run-through where the audience display shows a menu, Settings, the host's private view or site chrome. `[manual]`, Alfian, before first event use.
- A new volunteer runs a full READ itinerary after a 10-minute walkthrough. `[manual]`.

### 7.2 Business metrics

- Used at one READ, one NOR and one BTB session within 4 weeks of the first Windows build.
- No cost beyond the GitHub plan already in use.

### 7.3 Technical metrics

- Every criterion ID in section 10 is covered by at least one automated test or carries a `[manual]` marker with a named checker.
- Cached page or Quran content appears in the host window within 1 second of the click on the reference laptop. `[manual]`.
- "Send to screen" to visible on the audience display within 500 ms for cached content. `[manual]`.
- Bundled Quran files match their recorded SHA-256 hashes in every build.

## 8. Technical considerations

### 8.1 Integration points

- revamp.sg (Squarespace): pages fetched by the app's native side, not by a webview, to avoid cross-origin limits. `?format=json` is tried first if the session 1 spike proves it; otherwise HTML is fetched and parsed. Slide images come from `images.squarespace-cdn.com`.
- sunnah.com: embedded as a separate web surface in the host window with injected CSS. Selectors live in config.
- Tanzil: text, translation and metadata are bundled files. No runtime calls.
- Update feed: a static `latest.json` and installer on a public URL (see 8.6).
- Tablet displays: a web server inside the app, off by default, that serves the audience picture to browsers on the same local network (area K). It sends the presenting state, not video; each tablet draws the picture itself (amended 12 December 2026, Alfian).

### 8.2 Data storage and privacy

- No personal data is collected. No analytics. No network calls except: resource URLs in config, sunnah.com when the Sunnah view is open, and the update feed.
- When Tablet displays is on, the app listens on the local network and any device on that network can see what is on the audience display. There is no password (Alfian's decision, 12 December 2026: the network is private and not connected to the internet). Nothing a tablet sends can change what is shown. When it is off, the app listens on no network port (amended 12 December 2026, Alfian).
- Config: one JSON file in the OS app-config folder.
- Cache: fetched pages and images in the OS app-data folder.
- Picked PDFs are copied into the app-data folder so the original can be moved or deleted.
- Logs: rotating text files in the OS app-log folder. Logs record URLs and errors, never file contents.

### 8.3 Scalability and performance

- Quran data is 6,236 verses. Loaded and indexed once at start. A juz is at most a few hundred verses and must paginate without blocking input for more than 200 ms.
- Slide decks up to 100 pages or images. Thumbnails are rendered lazily.
- Cache size for the seeded resource list is expected under 100 MB.

### 8.4 Potential challenges

- A native child web surface (the Sunnah view) draws above the app's own page. A selection overlay drawn by the page cannot cover it. The screenshot flow therefore captures the window first, hides the Sunnah view, and lets the host select on the frozen image (see US-039).
- Verse pagination needs real text measurement with the bundled Arabic font. It cannot be tested in Node. It is tested in headless WebKit and Chromium.
- macOS requires the user to grant Screen Recording permission before any app can capture a window. The first screenshot on macOS shows a system prompt.
- Display plug and unplug events are not assumed to exist. The app polls the monitor list.

### 8.5 Target environments and runtime baseline

| Target | Role | Minimum | Web runtime | Stand-in for headless tests |
|---|---|---|---|---|
| Windows | Release target | Windows 10 version 1809, 64-bit. Event laptop versions are unknown; Alfian records each one `[manual]` | WebView2 (Chromium), evergreen | Playwright Chromium |
| macOS | Development and first-pass test | Version on Alfian's Mac, recorded in the setup guide `[manual]` | WKWebView (WebKit) | Playwright WebKit |
| Linux | CI and build sessions only | Ubuntu runner | none shown to users | n/a |

Critical-path libraries and what each must prove on both runtimes:

| Library or feature | Status in the brief | Proof required |
|---|---|---|
| pdf.js (legacy build) | Candidate, unverified | Renders a fixture PDF page in headless WebKit and Chromium from the production bundle |
| Bundled fonts (Scheherazade New, DM Sans, Cormorant Garamond) | Decision | Load from the bundle with network blocked, in both engines |
| Fullscreen on a chosen monitor | Unverified on hardware | Placement logic unit-tested; real window `[manual]` on macOS and Windows |
| Window screenshot | Unverified for the app's own window | Crop logic unit-tested; real capture `[manual]` on macOS and Windows |
| Embedded second web surface | Candidate; multi-webview in one window is an unstable framework feature | Session 1 spike decides the mechanism; real embed `[manual]` on both |
| Updater | New, unverified | Version comparison and state logic unit-tested; real update `[manual]` on Windows |
| Tablet server and live stream (amended 12 December 2026, Alfian) | New, unverified on hardware | Server routes and stream tested in `cargo test`; the tablet page tested in headless Chromium and WebKit against the real server; a real tablet `[manual]` |

Tablet displays (amended 12 December 2026, Alfian): the tablet page runs in Chrome for Android 105 or newer (the same `chrome105` build target as the app). Its stand-in for headless tests is Playwright Chromium; WebKit is run as well. Tablets are not a row in the table above because they run no app code other than that one page. The Android version of each tablet is recorded by Alfian `[manual]`.

### 8.6 Distribution, versioning and updates

- Windows: an NSIS `.exe` installer built by GitHub Actions, per-user install, unsigned. The installer embeds the WebView2 bootstrapper for machines that lack WebView2 (needs internet during install on those machines only). Exact option names are confirmed in session 1.
- macOS: a `.dmg` or `.app` built on Alfian's Mac for testing. Not notarized. Amended 11 December 2026 (Alfian): a manual run of the macOS workflow given a release tag attaches the ad-hoc signed `.dmg` (Apple Silicon) to that GitHub Release. Amended 14 December 2026 (Alfian: "get the remote update done for both windows and mac"): the same run, when the updater key secret exists, also attaches the signed macOS update archive and adds its `darwin-aarch64` entry to that release's `latest.json`, so macOS installs updates in the app like Windows (US-046-AC7, US-046-AC8). A Mac on a version without the in-app install updates by hand once with the next `.dmg`.
- Version numbers: `MAJOR.MINOR.PATCH`, numbers only. One version value, stored in one place, drives the installer, the About card and the update feed.
- Update mechanism: the framework's updater. Update files are signed with an updater key pair (free, generated once; this is separate from Windows code signing). The public key ships in the app. The private key is a GitHub Actions secret that Alfian creates. No session ever sees it.
- Update feed location (decision D1, closed): the repo `mdalfianahmad/revamp-presenter` is public. The release workflow attaches the installer, its signature and `latest.json` to a GitHub Release. The app reads `https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json`. A build with no updater key configured still produces an installer; it just carries no update signature.
- What survives an update or a reinstall: config, cache, copied PDFs, juz memory, bookmark, logs.
- Uninstall: Windows "Installed apps" entry. Uninstall removes the program. App data is left in place unless the uninstaller's "delete app data" box is ticked.

### 8.7 Build and CI budget

- The repo is public, so standard GitHub-hosted runners are free. The rules below still apply, to keep runs short and the queue clear. If the repo is ever made private, Windows minutes bill at 2× and macOS at 10× the Linux rate.
- Rules, in the workflows from session 1:
  - Pushes that change only `*.md`, `docs/**`, `design/**` or `prompts/**` run nothing.
  - Pull requests run Linux tests only.
  - The Windows build runs only on a version tag or a manual run.
  - macOS is built on Alfian's Mac, not in CI. A manual-run macOS job exists but is off by default.
  - A newer push cancels an older run on the same branch. Toolchains and browsers are cached.
- Expected duration: Linux test run about 8 minutes; Windows build about 15 minutes. Confirmed after the first runs.

### 8.8 Rejected alternatives

- Quran Foundation API: needs a server-held secret and limits caching to 7 days. Rejected for bundled Tanzil text.
- Sunnah.com API card: no search endpoint, no key. Rejected for v1.
- sunnah.com in an iframe: the app cannot inject CSS into a cross-origin frame, and sites commonly forbid framing. Rejected for a separate web surface.
- Embedding revamp.sg and hiding its chrome with CSS: breaks offline use and gives no clean slide list. Rejected for fetch-and-render.
- Live parsing of `/read-itinerary`: the live wording would erase the READ/NOR difference. Rejected for a seeded, editable list.
- The CSV's English columns: both are modified copies of the translation (end punctuation and some opening quote marks removed; brackets removed in one). Rejected for Tanzil's `en.sahih` file verbatim.
- Mirroring the host screen: shows everything. Rejected for explicit send.
- Tablet displays by screen-share video: adds encoding delay and blurs text. Rejected for sending the presenting state to a page that draws it (amended 12 December 2026, Alfian).
- Tablet displays as an Android app first: needs a second build pipeline, a signing key and an install on every tablet, and no session can test it. Rejected for a browser page; an app that wraps the same page stays possible later (amended 12 December 2026, Alfian).
- A password or pairing code for tablets: rejected by Alfian for a private network with no internet (amended 12 December 2026, Alfian).

### 8.9 Known limitations

- Hadith needs internet.
- If sunnah.com changes its layout, hidden parts reappear on the host until selectors are edited.
- Translation licence: Tanzil's terms allow non-commercial use and say other uses need permission from the translator or publisher. Tanzil does not name the copyright holder and does not explicitly grant redistribution inside an app. The project relies on its non-commercial use. This is recorded, not resolved.
- Unsigned installer: SmartScreen warning on install, and possibly again after an update.
- The repo is public: the source, the logos, the Quran text files and the translation file are downloadable by anyone.
- macOS: Screen Recording permission prompt on first screenshot; the app may need a restart after granting it. Unverified.
- In-app update install is a Windows feature. On macOS the app only reports that an update exists.
- A verse too long for one audience page at the smallest text size is shown across more than one page.
- Tablet displays (amended 12 December 2026, Alfian): a network that blocks devices from reaching each other (many guest Wi-Fi networks) cannot be used. Windows asks once to allow the app through its firewall. A browser cannot keep a tablet awake over a plain local address, so each tablet needs Android's "Stay awake" setting, and one tap after the page opens to go full screen. A slide image that the laptop shows straight from the internet (not from its saved copy) does not appear on a tablet that has no internet. The laptop's number address can change between venues; the name address (`http://revamp.local:8317/` by default) is meant to keep working, but whether a tablet can look the name up depends on its Android version (12 or newer is expected to) and is unverified until tried. Two laptops running tablet displays with the same name on one network clash.

## 9. Milestones and sequencing

### 9.1 Project estimate

9 build sessions in Claude Code on the web, run one after another by one orchestrating session, each reviewed by a separate fresh-context pass before it is merged. Alfian's manual checks are batched at the build point.

### 9.2 Team size

One maintainer (Alfian) plus Claude Code sessions. One or two volunteers for the event trial.

### 9.3 Suggested phases

1. Foundation and spikes: scaffold, test harness, target-environment contract, CI, the unverified items from the brief as spikes.
2. Shell and navigation: two windows, config, Home, hubs, itineraries, Settings resource list.
3. Presenting core: send, control bar, keyboard, Black, Stop, audience rendering.
4. Content: revamp.sg pages, PDFs, Quran.
5. Displays, Sunnah, screenshot.
6. Offline, updates, installer, release.

### 9.4 External gates (not development time)

- Windows test laptop: Alfian needs access to one for every `[manual]` Windows check. No date.
- Updater key pair: created by Alfian at the build point, before the first tagged release. Until then builds carry no update signature.
- Session 1 spike results can change the mechanism for the Sunnah view and the screenshot. The candidate and one fallback are built behind one interface. Neither is proven on real hardware until the build point.

### 9.5 Build point and autonomy

Decision (Alfian, 3 December 2026): sessions ask him nothing and wait for nothing until the build point.

- Build point: all 9 sessions merged to `main`, the Linux suite green on `main`, the coverage checksum showing no uncovered automated criterion, and one successful Windows installer build in GitHub Actions.
- Before the build point, a session that meets a fork decides by the rule "closest to this PRD and the brief, cheapest to reverse", and records the decision in `NOTES.md` under "Decisions for Alfian".
- A session never decides its way past these: changing any file under `data/`, handling a secret, dropping a criterion, or contradicting a criterion. Those end the session as failed and stop the run.
- Every `[manual]` criterion is checked by Alfian at the build point, from `docs/MANUAL-CHECKS.md`. Until then it is recorded as unverified, never as passed.
- Risk accepted with this decision: mechanisms that need real hardware (second display, embedded sunnah.com, window capture, installer, updater) are first exercised at the build point. A failure there costs a follow-up session.

### 9.6 Tablet displays phase (amended 12 December 2026, Alfian)

Decision (Alfian, 12 December 2026): area K is built by three sessions run one after another by one orchestrating session (`prompts/RUN-TABLETS.md`), each reviewed by a separate fresh-context pass before it is merged. The rules of 9.5 apply unchanged: sessions ask him nothing and wait for nothing, decide forks by "closest to this PRD and the brief, cheapest to reverse", record them in `NOTES.md`, and never decide past `data/`, a secret, or a dropped or contradicted criterion.

- Tablet point: sessions 26 to 28 merged to `main`, the Linux suite green on `main`, and the coverage checksum showing no uncovered automated criterion.
- Serial, not parallel: the three sessions share the bridge, the build config and the handoff files, and a parallel run would need a second full build tree in one sandbox. The time saved is small next to the risk of a stalled run.
- Every `[manual]` criterion of area K is checked by Alfian after the tablet point, with real tablets, from `docs/MANUAL-CHECKS.md`. No release is tagged before those checks.
- Risk accepted: the first real tablet is tried after the tablet point. Sessions prove the server and the page against each other in headless browsers only.

## 10. User stories

### Story index

| ID | Title | Area |
|---|---|---|
| US-001 | App shell with host and audience windows | A. Foundation |
| US-002 | Config store | A. Foundation |
| US-003 | Logging and error messages | A. Foundation |
| US-004 | Target-environment contract | A. Foundation |
| US-005 | Session 1 spikes | A. Foundation |
| US-006 | CI workflows and budget rules | A. Foundation |
| US-007 | Home with three logo buttons | B. Navigation |
| US-008 | Programme hubs and CLASS submenu | B. Navigation |
| US-009 | READ and NOR itineraries | B. Navigation |
| US-010 | Back, breadcrumb and rail | B. Navigation |
| US-011 | Fetch and extract a revamp.sg page | C. Resource pages |
| US-012 | Slides view | C. Resource pages |
| US-013 | Text view | C. Resource pages |
| US-014 | Untrusted content handling | C. Resource pages |
| US-015 | Page fetch failures | C. Resource pages |
| US-016 | Pick a slide PDF | D. PDF slides |
| US-017 | PDF slide view | D. PDF slides |
| US-018 | PDF failures | D. PDF slides |
| US-019 | Quran data loading and integrity | E. Quran |
| US-020 | Whole surah mode | E. Quran |
| US-021 | Juz mode | E. Quran |
| US-022 | Pick verses mode | E. Quran |
| US-023 | Arabic only or Arabic plus translation | E. Quran |
| US-024 | Basmalah line | E. Quran |
| US-025 | Audience verse paging | E. Quran |
| US-026 | Bookmark | E. Quran |
| US-027 | Tanzil credit and notice | E. Quran |
| US-028 | Send to screen | F. Presenting |
| US-029 | Live control bar | F. Presenting |
| US-030 | Presenting keyboard | F. Presenting |
| US-031 | Black, Stop and the rail Present button | F. Presenting |
| US-032 | Status and audience preview | F. Presenting |
| US-033 | Audience window rendering | F. Presenting |
| US-034 | Detect displays and place the audience window | G. Displays |
| US-035 | Big-window fallback | G. Displays |
| US-036 | Display changes, sleep and wake | G. Displays |
| US-037 | Embedded sunnah.com | H. Sunnah and screenshot |
| US-038 | Sunnah offline and failures | H. Sunnah and screenshot |
| US-039 | Screenshot a selected area | H. Sunnah and screenshot |
| US-040 | Settings: display, idle screen, text size | I. Settings and offline |
| US-041 | Resource list editor | I. Settings and offline |
| US-042 | Prepare for offline | I. Settings and offline |
| US-043 | Cached pages | I. Settings and offline |
| US-044 | Windows installer and first launch | J. Lifecycle and updates |
| US-045 | Update check when the app opens | J. Lifecycle and updates |
| US-046 | Install an update without losing data | J. Lifecycle and updates |
| US-047 | Quit, single instance, uninstall | J. Lifecycle and updates |
| US-048 | macOS development build | J. Lifecycle and updates |
| US-049 | Host layout at real sizes | B. Navigation |
| US-050 | Tablet server | K. Tablet displays |
| US-051 | Live stream and images | K. Tablet displays |
| US-052 | Tablet page | K. Tablet displays |
| US-053 | Tablet displays settings | K. Tablet displays |
| US-054 | Presenting to tablets without a display | K. Tablet displays |
| US-055 | Tablet setup guide | K. Tablet displays |
| US-056 | Find the laptop by name | K. Tablet displays |
| US-057 | QR code for the address | K. Tablet displays |
| US-058 | Mawlid menu | L. Rail menus and the website list |
| US-059 | PDFs page | L. Rail menus and the website list |
| US-060 | Resources list follows the website | L. Rail menus and the website list |
| US-061 | Qasidahs from the website | L. Rail menus and the website list |
| US-062 | Ramadan qasidahs in Resources | L. Rail menus and the website list |
| US-063 | Update from the website | L. Rail menus and the website list |
| US-064 | Resources in tabs | L. Rail menus and the website list |

### Shared contracts

Only things used by more than one area. Names are fixed. Sessions do not rename them.

**Repo data files (committed by prep, never edited by a session)**

| Path | Content | SHA-256 |
|---|---|---|
| `data/quran_tanzil_uthmani_saheeh_2026-12-03.csv` | 6,236 rows. Used columns: `surah`, `ayah`, `arabic_tanzil_uthmani`. Other columns are not used by the app | `d049bfe810dba84cb4bad4b44f109687f30c0eacd7eb40be85cab98b6fe4126c` |
| `data/en.sahih.txt` | Tanzil Saheeh International, `surah\|ayah\|text` lines, then a `#` comment footer | `a1778a1a56695d9b59ae910809ec46d9f4a55f05961de51cd56e6ebcf9040883` |
| `data/quran-data.xml` | Tanzil metadata: surah names, verse counts, 30 juz start points | recorded in `data/SHA256SUMS` |
| `data/TANZIL_NOTICE.txt` | Tanzil copyright block | `72493509d507314f60c018fd33aa57d9064a0de42be8926745e4953f59925c62` |
| `assets/logos/revamp.png`, `relite.png`, `btb.png` | Programme logos | recorded in `data/SHA256SUMS` |

**Text rule.** Arabic and translation strings are displayed exactly as stored. No trimming, normalising, re-punctuating, bracket removal or re-encoding. Splitting a string across two display elements is allowed only where a story says so, and the parts joined back with the original separator must equal the stored string.

**Verse reference.** `{surah: 1..114, ayah: 1..n}`. Written `surah:ayah`, for example `18:10`.

**Resource tree (config).** A tree of nodes. Every node has `id` (stable string), `label` (editable) and `type`:

| type | Extra fields | Opens |
|---|---|---|
| `menu` | `children[]`, `programme` (`revamp` \| `relite` \| `btb`) | A hub or an itinerary list (`layout`: `hub` \| `list`). A `menu` inside a `list` is shown in that list as a heading over its own items, not as a row (the Resources sections and subgroups); no new field or `layout` value (amended 5 December 2026, Alfian) |
| `page` | `url` (http or https), `render` (`auto` \| `slides` \| `text`, default `auto`) | Slides view or text view |
| `quran` | `mode` (`surah` \| `juz`), `surah` (1..114, when mode is `surah`) | Quran view |
| `pdf` | `slot` (`remind` \| `btb-zikir` \| `btb-dua` \| `hadrah-basaudan` (amended 30 December 2026, Alfian)) | PDF slide view |

Seed tree: Home → REVAMP (READ list, REMIND pdf, CLASS hub with 2 pages), RELITE (NOR list, RECHARGE page), BTB (2 pdf items). READ and NOR lists hold the 11 items in the brief; item 7 is `quran` juz for READ and `quran` surah 67 for NOR. Seed URLs are on `https://www.revamp.sg`. Home also holds the Resources list, a `menu` with `id` `resources` and `layout` `list`, after BTB: (since 31 December 2026 without "Mawlid", US-064-AC4) three sections ("Du'ā` & Ażkār", "Mawlid", "Islamic Seasons") holding nine subgroups and 32 `page` items (the "Mawlid" section holds its one item directly, as the site has no subgroup for it; the two Interactive Learning Guides are not included) (amended 5 December 2026, Alfian), labels and links copied from `https://www.revamp.sg/resources`. Home shows only the three programme buttons; the rail Resources entry opens this list (amended 5 December 2026, Alfian). Home also holds the Mawlid menu, `id` `mawlid`, `layout` `hub`, opened by its rail entry only: Dhiya ul Lami (`page`) and Hadrah Basaudan (`pdf`). The Resources list may carry `site` (`{url, sections: [{category, id}], exclude[], known?}`: the web page it follows, which of the page's categories go to which section, addresses left out, and address to label at the last read) (amended 30 December 2026, Alfian). Any list may carry `site`, also one inside another; `format` `links` reads a page that is a plain list of links, `headings` a page of links under headings (each heading is a category; amended 31 December 2026, session 39), and `idPrefix` starts the ids of pages found there. Home also holds the list `qasidah-site` (website qasidahs the bundled PDF lacks, shown in the Qasidah view) and Resources the group `res-ramadan-qasaid`, after Ramaḍān (amended 31 December 2026, Alfian).

**Content kinds (what can be live).**

| kind | Payload | Paged | Scrolls | Zooms |
|---|---|---|---|---|
| `slides` | ordered image list, current index | yes | no | no |
| `pdf` | slot, page count, current page, one image per page. Exactly one origin instead of the slot is also allowed: `source` (`qasidah`, the bundled Qasidah PDF) with `firstPage` (1-based page in that PDF where the sent section starts; page count, current page and images count within the section), or `added` (the id `added:qasidah-<n>` of a qasidah added in the app; the whole PDF is sent, as for a slot; also a PDF from the PDFs page, whose id has the same form, amended 30 December 2026, Alfian) (amended 5 December 2026, Alfian) | yes | no | no |
| `text` | sanitised HTML, zoom percent, scroll fraction 0..1 | no | yes | yes |
| `quran` | verse list, text mode, scale percent, current page | yes | no | yes |
| `image` | one PNG (screenshot) | no | no | no |

**Presenting state (single source of truth, owned by area F).**

- `audience`: `idle` | `live` | `black`.
- `live`: null, or `{kind, payload, title}`. A snapshot taken at the moment of sending. Later changes in the host view do not alter it.
- `keyboard`: `on` | `off`. Resets to `on` at every Send.
- Transitions: Send → `live`. Black toggles `live` ↔ `black` and keeps `live` data. Stop → `idle`, `live` = null. Send while `black` → `live` with the new content.

**Config file.** `config.json` with `configVersion` (integer). Keys other areas read: `resources` (tree), `display.target` (`auto` or a monitor name), `display.fallbackWindow` (bool, default true), `idle.screen` (`none` \| `revamp` \| `relite` \| `btb`, default `revamp`), `text.defaultZoom` (100..260 step 20, default 160), `quran.textMode` (`ar` \| `ar+tr`, default `ar+tr`), `quran.lastJuz` (1..30, default 1), `quran.bookmark` (verse reference or null), `pdf.slots` (per slot: stored file name, original name, picked date), `sunnah.url`, `sunnah.hideSelectors[]`, `sunnah.allowedHosts[]`, `updates.checkOnStart` (bool, default true). Also (amended 5 December 2026, Alfian): `rail.entries` (`[{view, label}]`, `view` `resources` \| `qasidah`, the rail entries below Sunnah in order; seed Resources then Qasidah) and `qasidah.added` (`[{id, file, transliteration, arabic, originalName, added}]`, qasidahs added in the app in the order added, `arabic` a string or null, names stored exactly as typed; seed empty). Both are filled from the seed on load when a stored config lacks them, so `configVersion` is unchanged. There is no `resourcesSite` key (added by session 17, removed by session 19; an installed config that still has it keeps it as an unknown key). `configVersion` 5 (amended 30 December 2026, Alfian): `rail.entries` views `mawlid` and `pdfs`; `pdf.added` (PDFs from the PDFs page, records as in `qasidah.added`); the Mawlid menu and `site`. A file of version 4 gains them on load; every other value is kept.

**Error format.** Every user-visible failure shows a plain sentence plus a short code (for example `PAGE-FETCH-TIMEOUT`). The same code and the technical detail go to the log. Codes live in one catalogue, `src/log/errors.ts`, which is append-only. Added there for the Qasidah view: `QASIDAH-PDF` (bundled PDF), `QASIDAH-ADD`, `QASIDAH-REMOVE`, `QASIDAH-FILE` (qasidahs added in the app). `RESOURCES-NAV`, `RESOURCES-OFFLINE` and `RESOURCES-LOAD` stay in the catalogue but are unused since the embedded Resources page was replaced by the Resources list (amended 5 December 2026, Alfian). `UPLOAD-ADD`, `UPLOAD-REMOVE`, `UPLOAD-FILE` (the PDFs page) and `RESOURCES-SYNC` (amended 30 December 2026, Alfian).

**Test tagging.** Every automated test names the criterion ID it covers, verbatim, in its test name.

**Tablet displays (owned by area K) (amended 12 December 2026, Alfian).**

- Config keys: `remote.enabled` (bool, default false), `remote.port` (whole number 1024..65535, default 8317), `remote.name` (1 to 32 lowercase letters, digits or hyphens, not starting or ending with a hyphen, default `revamp`).
- Name address: `http://<remote.name>.local:<port>/`. While the server runs the app announces that name on the local network (mDNS) with the laptop's addresses, and an `_http._tcp` service on the port, so a saved bookmark keeps working when the laptop's number address changes.
- Routes, all read-only: `/` (the tablet page), `/stream` (the live stream), `/asset/<id>` (one image), and the files the tablet page loads from the app's bundle. Nothing else is served.
- Remote view, the JSON carried by every stream event: `{view, stage, build}`. `view` is the last published audience view (Presenting state plus the idle screen, exactly what the audience window is given), or null when nothing has been published, with every string value that is a `data:image/` URL replaced by `/asset/<id>`, and in a `slides` view every http or https slide image address too (amended 13 December 2026, Alfian, see US-051-AC3). `stage` is `{width, height}`, the audience window's inner size in CSS pixels at that publish, or null when there is no audience window. `build` is the app version. An event sent to a stream that already has the view before it may leave out `live.payload.html` (kind `text`) or `live.payload.verses` (kind `quran`) when that value did not change; it then also carries `kept`, the list of the names left out, and the tablet page takes them from the event before. The first event of every stream is whole (amended 24 December 2026, session 33).
- Reference size: when `stage` is null the tablet page and Quran paging both use the audience reference size owned by `src/presenting/limits.ts`.
- Remote status, what the host is told: `running` (bool), `port`, `addresses` (the laptop's non-loopback IPv4 addresses), `clients` (open streams), `name` (the announced name, or none when announcing failed), and an error code or none.
- Error codes added to the catalogue: `REMOTE-PORT`, `REMOTE-NO-NETWORK`, `REMOTE-START`, `REMOTE-NAME`.
- Limits (one module): 16 streams at once, a keep-alive every second (amended 13 December 2026, Alfian: was 15 seconds, see US-051-AC8), a client dropped after 10 seconds without accepting data, a retry every 2 seconds on the tablet.

### A. Foundation

**Owns:** project scaffold, both windows' entry pages, the platform bridge, config store, logger, test harness, target-environment contract, CI workflows, `SPIKES.md`, `docs/TARGETS.md`, `docs/PLATFORM.md`.
**Depends on:** nothing.

#### US-001 · App shell with host and audience windows

As the host, I want the app to open a host window and an audience window, so that private control and public display are separate from the start.

- `US-001-AC1` — On start, the app creates a host window titled "Revamp Presenter" showing Home.
- `US-001-AC2` — The audience page, loaded with no presenting state, renders the idle screen and no host UI element (no rail, top bar, buttons or text inputs).
- `US-001-AC3` — The audience page exposes no control that changes presenting state; a test that dispatches clicks and key presses at the audience page leaves presenting state unchanged. One exception: mouse or trackpad wheel input over the audience window while a `text` item is live (or black) is forwarded to the host as a wheel intent, and the host's presenting reducer decides, by the same rules as the wheel in the host window (keyboard `on`, live or black, `text` only); the audience page itself changes nothing and forwards no other input.
- `US-001-AC4` — When the audience page is created or reloaded while `audience` is `live`, it renders the current live content within one state request, without the host pressing Send again.
- `US-001-AC5` — `[manual]` On macOS, launching the built app shows both windows. Alfian, after session 1.
- `US-001-AC6` — `[manual]` On Windows, launching the installed app shows both windows. Alfian, after the first Windows build.

#### US-002 · Config store

As the maintainer, I want settings saved to one file safely, so that a crash never leaves a half-written config.

- `US-002-AC1` — With no config file, the app starts with the seed config from Shared contracts and writes it.
- `US-002-AC2` — A save writes to a temporary file and renames it over `config.json`; a test that kills the write midway leaves the previous file byte-identical.
- `US-002-AC3` — Two saves issued within 10 ms result in a file equal to the second save, never a mix.
- `US-002-AC4` — A `config.json` that is not valid JSON is renamed to `config.corrupt-1.json` (next free number), the seed config is loaded, and the host sees "Settings file was damaged and has been reset. Code CONFIG-CORRUPT."
- `US-002-AC5` — A config with a lower `configVersion` is migrated forward and keeps every value that still exists; tested with a fixture file at version 1, not with the current version constant.
- `US-002-AC6` — A config with a higher `configVersion` than the app knows is not overwritten; the app starts with it read-only and shows "Settings were made by a newer version. Code CONFIG-NEWER."
- `US-002-AC7` — Unknown keys in the file are preserved on save.

#### US-003 · Logging and error messages

As the maintainer, I want every failure to leave a readable trace, so that I can find the cause without a debugger.

- `US-003-AC1` — Every user-visible error contains a sentence and a code in the Error format.
- `US-003-AC2` — Each shown error writes one log line with timestamp, code and technical detail (URL, status, OS error).
- `US-003-AC3` — The log rotates at 1 MB and keeps 5 files.
- `US-003-AC4` — Logs never contain page HTML, verse text or PDF contents.
- `US-003-AC5` — "Open log folder" in the About card opens the log folder in the OS file manager. `[manual]` on macOS and Windows, Alfian.

#### US-004 · Target-environment contract

As the maintainer, I want the critical paths proven in both web engines from the production bundle, so that a green test run means something for the shipped app.

- `US-004-AC1` — A written baseline file lists each target, its minimum version and its stand-in engine, matching section 8.5.
- `US-004-AC2` — The contract suite runs the production bundle of the host and audience pages in headless WebKit and headless Chromium with all network requests blocked, and both pages render without console errors.
- `US-004-AC3` — With network blocked, text set in Scheherazade New, DM Sans and Cormorant Garamond reports those fonts as loaded in both engines; the bundle contains no request to a font CDN.
- `US-004-AC4` — A fixture PDF's first page renders to a non-blank canvas through pdf.js in both engines.
- `US-004-AC5` — Each contract test is shown failing once by removing the thing it depends on (the font file, the pdf.js worker), and that failure output is recorded in the session report.
- `US-004-AC6` — A session that adds a third-party runtime dependency or a browser or OS API adds a contract test for it in both engines before using it.

#### US-005 · Session 1 spikes

As the maintainer, I want the unverified items settled before feature work, so that later sessions build on known mechanisms.

Spikes: (a) revamp.sg `?format=json` versus HTML parse, from the native side; (b) embedded sunnah.com mechanism; (c) capturing the app's own window; (d) fullscreen on a chosen monitor; (e) pdf.js on both engines; (f) updater configuration and feed format.

- `US-005-AC1` — `SPIKES.md` has one entry per spike (a) to (f) with: what was tried, the result, the decision, and what remains `[manual]`.
- `US-005-AC2` — Spike (a) records the HTTP status and content type of `https://www.revamp.sg/doa-before-studying?format=json` as fetched from the session, and saves one HTML and (if available) one JSON response as test fixtures; if the session's network cannot reach the site, the entry says so and names the `[manual]` step for Alfian to capture the fixtures.
- `US-005-AC3` — Spike (b) names the chosen mechanism and one fallback, and states which framework feature flags it needs.
- `US-005-AC4` — Spikes (c), (d) and (f) each end with a numbered manual test script of 10 steps or fewer for macOS and for Windows.
- `US-005-AC5` — No spike result silently changes a decision in the brief: any spike outcome that conflicts with the brief is written in `NOTES.md` under "Decisions for Alfian" with the option chosen and why, and the option chosen is the one closest to the brief.
- `US-005-AC6` — `[manual]` Alfian runs the scripts for (b), (c), (d) on his Mac at the build point and records pass or fail per step.

#### US-006 · CI workflows and budget rules

As the maintainer, I want CI to spend minutes only where needed, so that the allowance lasts to release.

- `US-006-AC1` — A push changing only `*.md`, `docs/**`, `design/**` or `prompts/**` starts no workflow.
- `US-006-AC2` — A pull request runs the Linux test job only.
- `US-006-AC3` — The Windows build job runs only on a tag matching `v*.*.*` or a manual run, and uploads the installer as an artefact.
- `US-006-AC4` — A second push to the same branch cancels the first run.
- `US-006-AC5` — No workflow file and no documented commit convention uses a skip-CI marker on a commit that a release tag points at.
- `US-006-AC6` — A repo test parses the workflow files and asserts AC1 to AC4 from their `on:`, `paths-ignore` and `concurrency` settings.

### B. Navigation

**Owns:** Home, hub, list screens, rail, top bar, breadcrumb, host layout.
**Depends on:** Resource tree, Config file, Presenting state (read only, for the rail and status).

#### US-007 · Home with three logo buttons

As the host, I want three large logo buttons, so that I can pick the programme at a glance.

- `US-007-AC1` — Home shows exactly three buttons, in the order Revamp, Relite, BTB, each rendering its file from `assets/logos/` and its programme name from config.
- `US-007-AC2` — Each button is a real button element reachable by Tab, with an accessible name equal to the programme name.
- `US-007-AC3` — Hover, pressed and keyboard-focus states each change the button's computed style (three distinct states, asserted in a browser test).
- `US-007-AC4` — Clicking a button opens that programme's hub.
- `US-007-AC5` — `[manual]` The three logos are legible and not cropped at 1280×800. Alfian, by eye, on macOS.

#### US-008 · Programme hubs and CLASS submenu

As the host, I want each programme to list its activities, so that I can reach content in one more click.

- `US-008-AC1` — REVAMP hub lists READ, REMIND, CLASS; RELITE hub lists NOR, RECHARGE; BTB hub lists PRE-CLASS ZIKIR, POST-CLASS DUA; labels come from config.
- `US-008-AC2` — CLASS opens a hub with "Doa before class" and "Doa after class".
- `US-008-AC3` — Each hub uses its programme's colours from the brief (Revamp maroon `#7A1416`, Relite teal `#1C353D`, BTB green `#37543C`).
- `US-008-AC4` — Opening a `page`, `quran` or `pdf` node opens the matching content view; opening a `menu` node opens a hub or list by its `layout`.
- `US-008-AC5` — A node whose `type` is unknown is shown disabled with "Unsupported item. Code NAV-TYPE." and does not crash the hub.

#### US-009 · READ and NOR itineraries

As the host, I want the itinerary as a numbered list, so that I can follow the evening in order.

- `US-009-AC1` — READ lists the 11 seeded items in order, numbered 1 to 11, each with a tag: "Slides", "Page" or "Quran".
- `US-009-AC2` — READ item 7 opens the Quran view in juz mode at `quran.lastJuz`; NOR item 7 opens the Quran view in whole-surah mode at surah 67; the other 10 items are identical between the two lists.
- `US-009-AC3` — Items 3 and 5 open the Quran view in whole-surah mode at surah 36 and surah 18.
- `US-009-AC4` — Changing an item's label or URL in config changes the list without a rebuild.
- `US-009-AC5` — The tag for a `page` item with `render: auto` shows "Page" until the page has been fetched once, then "Slides" or "Page" by what was found.

#### US-010 · Back, breadcrumb and rail

As the host, I want to always know where I am and get Home in one click, so that I never get lost mid-event.

- `US-010-AC1` — The breadcrumb shows the path of labels from Home to the current view.
- `US-010-AC2` — Back goes up one level and is hidden on Home.
- `US-010-AC3` — The rail shows, top to bottom: logo, Home, Present/Stop, Black, Quran, Sunnah, Resources, Qasidah, Mawlid, PDFs, and Settings at the bottom (amended 30 December 2026, Alfian).
- `US-010-AC4` — Rail Quran opens the Quran view (whole surah, last used surah or 1); rail Sunnah opens the Sunnah view; rail Settings opens Settings; each replaces the navigation path with Home → that view.
- `US-010-AC5` — Navigating with the rail, Back or Home never changes Presenting state.

#### US-049 · Host layout at real sizes

As the host, I want every control reachable on a small laptop, so that display scaling does not hide a button.

- `US-049-AC1` — At a host viewport of 1024×600, every rail button, the control bar's nine controls and "Send to screen" are visible or reachable by scrolling their own container; none is clipped without a scrollbar. The rail shows whole, without scrolling, its buttons at least 44 px high (amended 30 December 2026, Alfian).
- `US-049-AC2` — At 1280×800 the layout matches the design artboard proportions (rail 92 px, top bar 72 px).
- `US-049-AC3` — At 1920×1080 content areas grow; text lines in the text view stay at or under 780 px wide.
- `US-049-AC4` — The host window cannot be resized below 1024×600.
- `US-049-AC5` — The Quran and PDF views keep 40 px from the rail and the right edge (the Quran view 20 px in a window up to 1100 px wide or 700 px high), and the Quran controls and title are centred over the verses (added 31 December 2026, Alfian).

### C. Resource pages

**Owns:** page fetcher, extractor, sanitiser, slides view, text view.
**Depends on:** Resource tree (`page` nodes), Content kinds `slides` and `text`, Error format, cache interface from area I.

#### US-011 · Fetch and extract a revamp.sg page

As the host, I want only the page's content, so that the audience never sees the website around it.

- `US-011-AC1` — Pages are fetched by the native side, not by a webview; a test asserts the host page issues no cross-origin fetch for page content.
- `US-011-AC2` — From the saved fixture of `/doa-before-studying`, extraction returns exactly 9 slide images in order Slide1 to Slide9 (each appears twice in the source; duplicates are removed by image URL without its query string).
- `US-011-AC3` — Extraction returns the page title and the main content only: no header, navigation, footer, cookie banner or script.
- `US-011-AC4` — With `render: auto`, a page with 1 or more content images hosted on `images.squarespace-cdn.com` opens as slides; a page with none opens as text; `render: slides` or `text` forces the view.
- `US-011-AC5` — A page with both slide images and text opens as slides under `auto`.
- `US-011-AC6` — Only `http` and `https` URLs are fetched; any other scheme is refused with code `PAGE-URL-SCHEME` and no request is made.
- `US-011-AC7` — The fetch times out after 15 seconds.

#### US-012 · Slides view

As the host, I want to step through a page's slides, so that I can lead a doa slide by slide.

- `US-012-AC1` — The view shows the current slide, a counter "n / total", previous and next buttons, and a thumbnail strip; clicking a thumbnail selects that slide.
- `US-012-AC2` — Previous on slide 1 and next on the last slide do nothing and do not wrap.
- `US-012-AC3` — When not live, or when the presenting keyboard is off, Left and Right change the host's slide.
- `US-012-AC4` — "Send to screen" sends kind `slides` with the image list and the slide currently shown.
- `US-012-AC5` — An image that fails to load shows a placeholder with "Slide n could not be loaded. Code SLIDE-IMG." and the other slides still work.
- `US-012-AC6` — With 100 slides, thumbnails outside the visible strip are not loaded until scrolled into view.

#### US-013 · Text view

As the host, I want a page's text enlarged, so that the room can read it.

- `US-013-AC1` — The text view opens at `text.defaultZoom` and shows the zoom as a percentage.
- `US-013-AC2` — A− and A+ change zoom in steps of 20 between 100 and 260 and are disabled at the limits.
- `US-013-AC3` — Arabic runs render right-to-left in Scheherazade New.
- `US-013-AC4` — "Send to screen" sends kind `text` with the sanitised content, the current zoom and scroll fraction 0.
- `US-013-AC5` — Changing zoom in the host view after sending does not change the live zoom.

#### US-014 · Untrusted content handling

As the maintainer, I want fetched HTML made safe, so that a compromised or changed page cannot run code in the app.

- `US-014-AC1` — Sanitised output contains only: headings, paragraphs, line breaks, lists, blockquotes, emphasis, spans with `dir` or `lang`, and images from the extraction; every other element and every attribute beginning with `on` is removed.
- `US-014-AC2` — A fixture page containing a script tag, an inline event handler, an iframe and a `javascript:` link renders with none of them present and no script executed (asserted by a sentinel variable staying unset).
- `US-014-AC3` — Links render as plain text; clicking them navigates nowhere.
- `US-014-AC4` — The host and audience pages run under a content security policy that forbids inline script and remote script; a test loads a page that tries both and asserts both are blocked.
- `US-014-AC5` — The Sunnah surface cannot call any app command; a test page loaded in that surface that attempts a command call gets no access.

#### US-015 · Page fetch failures

As the host, I want a clear message when a page will not load, so that I can move on.

- `US-015-AC1` — No network and no cached copy: "This page needs internet and has not been saved for offline. Code PAGE-OFFLINE."
- `US-015-AC2` — HTTP 404: "This page was not found. Check its link in Settings. Code PAGE-404." with the URL shown.
- `US-015-AC3` — Timeout: "The page took too long to load. Code PAGE-FETCH-TIMEOUT." with a Retry button.
- `US-015-AC4` — A page that fetches but yields no title, no text and no images: "Nothing readable was found on this page. Code PAGE-EMPTY."
- `US-015-AC5` — A failure in the host view never changes Presenting state.

### D. PDF slides

**Owns:** PDF picker, PDF store, PDF slide view.
**Depends on:** `pdf.slots` in config, Content kind `pdf`, Error format.

#### US-016 · Pick a slide PDF

As the maintainer, I want to choose a PDF for each slot, so that REMIND and BTB slides can change weekly.

- `US-016-AC1` — Settings shows four slots: "REMIND slides", "BTB pre-class zikir", "BTB post-class dua", "Hadrah Basaudan" (amended 30 December 2026, Alfian), each with the original file name and picked date, or "[choose .pdf]" (for a slot whose PDF is packed with the app, "Comes with the app", US-058-AC3).
- `US-016-AC2` — Picking a file copies it into the app-data folder and records the slot only after the copy completes; a copy killed midway leaves the slot's previous file and record unchanged.
- `US-016-AC3` — A file that is not a readable PDF is refused with "This file is not a PDF the app can open. Code PDF-INVALID." and the slot is unchanged.
- `US-016-AC4` — Picking a new file for a slot whose PDF is live does not change the live content; the new file is used from the next Send.
- `US-016-AC5` — The OS file dialog opens filtered to `.pdf`. `[manual]` on macOS and Windows, Alfian.

#### US-017 · PDF slide view

As the host, I want each PDF page as one slide, so that it behaves like the web slides.

- `US-017-AC1` — The view shows one page at a time, letterboxed on black, with the same counter, previous, next and thumbnail strip as US-012.
- `US-017-AC2` — A portrait page and a 4:3 page are each fully visible with black bars; neither is cropped or stretched (aspect ratio asserted).
- `US-017-AC3` — "Send to screen" sends kind `pdf` with the slot and the page currently shown.
- `US-017-AC4` — A 100-page fixture PDF opens and reaches page 100; thumbnails render lazily.
- `US-017-AC5` — The fixture PDF renders through pdf.js in headless WebKit and headless Chromium from the production bundle.
- `US-017-AC6` — `[manual]` A real REMIND PDF shows every page with no missing text or images in the built macOS app and the installed Windows app. Alfian.

#### US-018 · PDF failures

As the host, I want to know when a slot has no usable PDF, so that I can fix it before the event.

- `US-018-AC1` — Opening an item whose slot is empty shows "No PDF chosen for REMIND slides. Choose one in Settings. Code PDF-NONE." with a button to Settings.
- `US-018-AC2` — If the stored copy is missing or unreadable, the view shows "The saved PDF could not be opened. Choose it again in Settings. Code PDF-MISSING."
- `US-018-AC3` — A page that fails to render shows a placeholder with code `PDF-PAGE`; other pages still work.
- `US-018-AC4` — "Send to screen" is disabled in all three failure states.

### E. Quran

**Owns:** Quran data loader, juz index, Quran view, verse paginator, bookmark, credits.
**Depends on:** Repo data files, Text rule, Verse reference, Content kind `quran`, `quran.*` config keys.

#### US-019 · Quran data loading and integrity

As the maintainer, I want the bundled text proven untouched, so that nothing in the build can alter it.

- `US-019-AC1` — A test computes the SHA-256 of each file in the Repo data files table and compares it with the recorded value.
- `US-019-AC2` — The loader yields 6,236 verses across 114 surahs, and the verse count of each surah equals the `ayas` value in `data/quran-data.xml`.
- `US-019-AC3` — For every verse, the Arabic string held in memory equals the CSV cell byte for byte, and the English string equals the text after the second `|` on that verse's line in `data/en.sahih.txt` byte for byte.
- `US-019-AC4` — Lines in `data/en.sahih.txt` that are empty or start with `#` are ignored as verses and never displayed as verse text.
- `US-019-AC5` — If a data file is missing or its verse count is wrong at start, the Quran view shows "Quran data failed its check. Reinstall the app. Code QURAN-DATA." and offers no verses.
- `US-019-AC6` — The app contains no code path that writes to, or rewrites, any file under `data/`; the columns `transliteration`, `english_saheeh_brackets_removed` and `english_saheeh_with_brackets` are never displayed.
- `US-019-AC7` — Surah names shown in the UI come from `tname` and `name` in `data/quran-data.xml`, unchanged.

#### US-020 · Whole surah mode

As the host, I want to open a whole surah by number or name, so that set readings take one step.

- `US-020-AC1` — Typing a number 1 to 114 and pressing Enter loads that surah's verses in order.
- `US-020-AC2` — Typing part of a surah's `tname` (case-insensitive) lists matches; choosing one loads it.
- `US-020-AC3` — While typing, a partial value (for example "1" on the way to "18") does not load a surah; loading happens on Enter or on choosing a match.
- `US-020-AC4` — A number outside 1 to 114 or a name with no match shows "No such surah" inline and the loaded surah is unchanged.
- `US-020-AC5` — Quick chips for surahs 36, 18 and 67 load those surahs.
- `US-020-AC6` — "Send to screen" sends kind `quran` with all verses of the loaded surah.

#### US-021 · Juz mode

As the host, I want to open a juz and have the app remember it, so that weekly READ continues where it left off.

- `US-021-AC1` — Juz n contains the verses from juz n's start in `data/quran-data.xml` up to the verse before juz n+1's start; juz 30 runs to 114:6.
- `US-021-AC2` — Juz 1 starts at 1:1, juz 2 at 2:142, juz 16 at 18:75, juz 30 at 78:1; the 30 juz together contain 6,236 verses with none repeated or missing.
- `US-021-AC3` — The juz start points are read from the metadata file; no start point is written as a literal in app code.
- `US-021-AC4` — Sending a juz to the screen saves it as `quran.lastJuz`; opening juz mode later starts at that juz. Only viewing a juz does not save it.
- `US-021-AC5` — Typing a juz number applies on Enter; values outside 1 to 30 show "Juz is 1 to 30" inline and change nothing.
- `US-021-AC6` — Where a juz crosses into a new surah, the surah name appears as a heading before that surah's first verse.

#### US-022 · Pick verses mode

As the host, I want to choose specific verses, so that a talk can show just the verses it quotes.

- `US-022-AC1` — Each verse of the loaded surah has a checkbox; the footer shows "n verses selected".
- `US-022-AC2` — Entering `18:10-12` and pressing Enter loads surah 18 and ticks verses 10, 11 and 12; `18:10` ticks one verse.
- `US-022-AC3` — Malformed or out-of-range input (`18:`, `18:12-10`, `18:999`, `115:1`) shows "Use the form 18:10-12" or "Surah 18 has 110 verses" inline and changes no ticks.
- `US-022-AC4` — "Send to screen" sends the ticked verses in ascending verse order regardless of the order ticked.
- `US-022-AC5` — With no verse ticked, "Send to screen" is disabled.
- `US-022-AC6` — Changing ticks after sending does not change the live content.

#### US-023 · Arabic only or Arabic plus translation

As the host, I want to choose whether the translation shows, so that recitation and study both work.

- `US-023-AC1` — A two-option control switches between "Arabic only" and "Arabic + translation"; the choice is saved as `quran.textMode`.
- `US-023-AC2` — With translation on, the fixed label "Saheeh International" is shown and each verse shows its English text under its Arabic.
- `US-023-AC3` — Arabic renders right-to-left in Scheherazade New from the bundle; English renders left-to-right.
- `US-023-AC4` — The live content keeps the text mode it was sent with; switching the host control does not change it.
- `US-023-AC5` — Every verse shows its reference (`surah:ayah`) beside it in the host view.

#### US-024 · Basmalah line

As the host, I want the basmalah on its own line at the start of a surah, so that it reads as it does in a mushaf, without the text being edited.

In the stored text, verse 1 of every surah except 1 and 9 begins with the basmalah as its first four space-separated words.

- `US-024-AC1` — For each of the 112 surahs other than 1 and 9, when verse 1 is displayed at the start of a surah, its first four space-separated words are shown as a separate line above, and the rest as verse 1.
- `US-024-AC2` — For each of those 112 surahs, the basmalah line, one space, and the remainder joined together equal the stored verse 1 string byte for byte.
- `US-024-AC3` — The basmalah line shows the stored words of that surah, including the different spelling in surahs 95 and 97; no shared or retyped basmalah string exists in app code.
- `US-024-AC4` — Surah 1 verse 1 is shown as verse 1 with no separate line; surah 9 shows no basmalah line.
- `US-024-AC5` — The basmalah line has no verse number and no English text under it.
- `US-024-AC6` — In pick-verses mode, ticking verse 1 sends the basmalah line with it.

#### US-025 · Audience verse paging

As the host, I want whole verses fitted to the screen, so that no verse is cut off mid-page.

- `US-025-AC1` — Verses are packed in order into pages; every page shows only whole verses at the current scale and nothing overflows the audience viewport (asserted at 1280×720, 1920×1080, 1024×768 and 3840×2160 in headless WebKit and Chromium).
- `US-025-AC2` — Each page shows a header with the surah name and the verse range on that page.
- `US-025-AC3` — Next and previous move one page; next on the last page and previous on the first do nothing.
- `US-025-AC4` — Zoom in and zoom out change the scale in steps of 10 between 60 and 160 percent, repaginate, and keep the first verse of the current page on the new current page.
- `US-025-AC5` — A verse that does not fit alone on a page at the current scale is shown alone at a reduced scale down to 60 percent; if it still does not fit (fixture: 2:282 with translation at 1024×768), it continues on the next page, split only at a space, with every word shown exactly once and in order.
- `US-025-AC6` — Concatenating the Arabic shown across all pages of a surah, in order, reproduces every stored verse string of that surah.
- `US-025-AC7` — Paginating juz 1 with translation at 1920×1080 completes without blocking input for more than 200 ms at a time.
- `US-025-AC8` — `[manual]` On a real projector, Arabic and English are readable from the back of the room at default scale. Alfian, at the venue.

#### US-026 · Bookmark

As the host, I want one bookmark, so that a long reading can resume at the exact verse next week.

- `US-026-AC1` — "Set bookmark" saves the first verse of the current live Quran page as `quran.bookmark`; when nothing Quran is live it saves the first verse visible in the host view.
- `US-026-AC2` — The bookmark is shown as text, for example "Bookmark 2:142"; with none set it reads "No bookmark" and "Resume from bookmark" is disabled.
- `US-026-AC3` — "Resume from bookmark" opens juz mode at the juz containing the bookmark, scrolled to that verse; sending it starts the audience on the page containing that verse.
- `US-026-AC4` — Setting a new bookmark replaces the old one after one confirmation step.
- `US-026-AC5` — The bookmark and `quran.lastJuz` are present after an app restart.

#### US-027 · Tanzil credit and notice

As the maintainer, I want the source credited as Tanzil requires, so that the licence terms are met.

- `US-027-AC1` — The About card shows "Quran text: Tanzil Project, Uthmani, version 1.1" with a link to `https://tanzil.net` that opens in the system browser.
- `US-027-AC2` — The About card shows "Translation: Saheeh International, from Tanzil.net".
- `US-027-AC3` — `TANZIL_NOTICE.txt` is included in the built app's resources, byte-identical to the repo file; "View notice" shows its full text.
- `US-027-AC4` — The comment footer of `data/en.sahih.txt` is preserved in the bundled file.

### F. Presenting

**Owns:** Presenting state, Send, control bar, presenting keyboard, Black, Stop, audience renderer, status dot, preview.
**Depends on:** Content kinds, Config (`idle.screen`), logos.

#### US-028 · Send to screen

As the host, I want the audience to see only what I send, so that browsing is private.

- `US-028-AC1` — Every content view (slides, text, Quran, PDF, Sunnah) has a "Send to screen" button; Home, hubs, lists and Settings have none.
- `US-028-AC2` — Send sets `audience` to `live` with a snapshot of the viewed content; the audience page renders it.
- `US-028-AC3` — After Send, navigating anywhere in the host, changing slide, scrolling, zooming or ticking verses in the host view leaves the audience render unchanged.
- `US-028-AC4` — Send on other content while live replaces the live content in one step, with no idle or host frame shown between (asserted on the audience state sequence).
- `US-028-AC5` — Send while `black` makes the new content visible.
- `US-028-AC6` — Menus, lists, Settings, the update banner and error messages are never part of any audience state.
- `US-028-AC7` — In the Sunnah view, "Send to screen" starts the screenshot selection (US-039); nothing is sent until the host confirms an area.
- `US-028-AC8` — When no audience window can exist (no second display and `display.fallbackWindow` off), Send shows "No screen to send to. Connect a display or turn on the big-window option. Code DISPLAY-NONE." and state stays `idle`. While tablet displays are running, US-054-AC1 applies instead (amended 12 December 2026, Alfian).

#### US-029 · Live control bar

As the host, I want controls for the live content at the top of my window, so that I can drive it while looking at something else.

- `US-029-AC1` — The bar is present exactly when `audience` is `live` or `black`, on every host screen including Settings.
- `US-029-AC2` — The bar shows the live title and nine controls: previous, next, scroll up, scroll down, zoom out, zoom in, Black, Stop, keyboard toggle.
- `US-029-AC3` — Controls that do not apply to the live kind are disabled, per the Content kinds table (for example scroll for `slides`, previous and next for `text`, all six for `image`).
- `US-029-AC4` — Previous and next change the live page or slide by one; scroll up and down move live text by 25 percent of the audience viewport height, clamped at top and bottom; zoom changes live text by 20 (100 to 260) and live Quran by 10 (60 to 160).
- `US-029-AC5` — Bar actions change only the live content; the host's private view of the same or other content is unchanged.
- `US-029-AC6` — Every bar control is a button with an accessible name and a target at least 44 px.

#### US-030 · Presenting keyboard

As the host, I want the arrow keys to drive the screen while live, with a switch to turn that off, so that I can also use the keys privately.

- `US-030-AC1` — While live with keyboard `on`: Right, Down and Page Down act as next for paged kinds; Left, Up and Page Up act as previous; for `text`, Down and Up scroll by 25 percent and Page Down and Page Up by 90 percent, and Left and Right do nothing.
- `US-030-AC2` — While live with keyboard `on`, those six keys do not move, scroll or page the host's private view.
- `US-030-AC3` — While the caret is in a text input, the six keys go to the input and not to the live content.
- `US-030-AC4` — The toggle switches `keyboard` to `off`; the six keys then act on the host view only, and the live content is driven only by the bar buttons.
- `US-030-AC5` — The toggle shows its state in text ("Keyboard: on" / "Keyboard: off"), not by colour alone.
- `US-030-AC6` — `keyboard` is `on` after every Send and has no effect when `audience` is `idle`.
- `US-030-AC7` — While `black`, the keys still move the live content.

#### US-031 · Black, Stop and the rail Present button

As the host, I want to blank or end the presentation instantly, so that I control what the room sees between items.

- `US-031-AC1` — Black sets `audience` to `black`: the audience page is fully black with no logo; pressing Black again restores the same content at the same page, scroll and zoom.
- `US-031-AC2` — Stop sets `audience` to `idle`, clears live content, hides the control bar and shows the idle screen.
- `US-031-AC3` — Black on the rail and on the bar are the same control and show the same state.
- `US-031-AC4` — The rail's Present/Stop button reads "Stop" while live or black and acts as Stop; while idle it reads "Present" and acts as "Send to screen" for the current view, and is disabled on views with no "Send to screen".
- `US-031-AC5` — Black while `idle` is disabled.

#### US-032 · Status and audience preview

As the host, I want to see what the room sees without turning around, so that I can trust the screen.

- `US-032-AC1` — The status text reads "Display ready", "Live", "Audience: black" or "No display" matching state, with a dot that is red only when live and not black.
- `US-032-AC2` — The live preview renders the audience state at 16:9 and updates within 500 ms of any state change; while live and the panel is expanded it sits in the large area or in the side panel (US-032-AC5 to AC7), and in the top bar when idle or the panel is collapsed (amended 25 December 2026, Alfian: was always the side panel).
- `US-032-AC3` — The preview shows the idle screen when idle and solid black when black.
- `US-032-AC4` — The preview is rendered from Presenting state, not from a capture of the audience window.
- `US-032-AC5` — After Send from a content view, the live preview takes the large area and the host's private view the side panel, with the private view's own position kept. A collapsed preview stays collapsed. (Added 25 December 2026, Alfian; AC6 to AC8 as well.)
- `US-032-AC6` — Opening another view while the live preview is large gives the large area back to the private view, with the live preview in the side panel.
- `US-032-AC7` — While live and expanded, one button swaps the two by hand. Swapping never publishes and never changes the audience state.
- `US-032-AC8` — While the private view is in the side panel, slides and PDF pages are listed as a scrollable grid of numbered thumbnails, drawn only once in view; choosing one selects it for "Send to screen" and leaves the audience unchanged.

#### US-033 · Audience window rendering

As an audience member, I want only the content on a black screen, so that nothing distracts.

- `US-033-AC1` — `slides`, `pdf` and `image` render one image centred on black, as large as possible with its aspect ratio kept, nothing else on screen.
- `US-033-AC2` — `text` renders the sanitised content in a centred column on black; base size is the audience height divided by 45, multiplied by the zoom percent.
- `US-033-AC3` — `quran` renders the current page per US-025.
- `US-033-AC4` — Idle renders by `idle.screen`: `none` is solid black; otherwise the chosen logo file centred on a cream plate (`#FBF8F3`) on black.
- `US-033-AC5` — The audience page shows no cursor, scrollbar, focus ring or tooltip.
- `US-033-AC6` — The audience page background is `#000000` in every state.
- `US-033-AC7` — `[manual]` The idle logo looks right on a real second display for each of the three logos. Alfian, on macOS.

### G. Displays

**Owns:** monitor polling, placement logic, audience window creation and movement.
**Depends on:** `display.*` config, Presenting state (read).

#### US-034 · Detect displays and place the audience window

As the host, I want the audience window to find the projector by itself, so that setup is plug and go.

- `US-034-AC1` — Placement is a pure function of (monitor list, monitor holding the host window, `display.target`, `display.fallbackWindow`) returning `fullscreen on monitor X`, `fallback window` or `none`; it is unit-tested with no window.
- `US-034-AC2` — With `display.target` `auto` and two monitors, it returns fullscreen on the monitor not holding the host window; with three, the first one that is neither primary nor holding the host window.
- `US-034-AC3` — With `display.target` naming a connected monitor, it returns that monitor even if it is primary; naming a monitor that is not connected behaves as `auto`.
- `US-034-AC4` — The audience window is borderless and never placed on the monitor holding the host window in fullscreen mode.
- `US-034-AC5` — `[manual]` On macOS with an external display, the audience window fills that display with no title bar, menu bar or dock. Alfian.
- `US-034-AC6` — `[manual]` On Windows with an external display in Extend mode, the audience window fills that display with no title bar or taskbar. Alfian.

#### US-035 · Big-window fallback

As the host, I want a separate window when there is no second display, so that I can rehearse or share the window in a call.

- `US-035-AC1` — With one monitor and `display.fallbackWindow` on, placement returns `fallback window`: a normal resizable window titled "Revamp Presenter: Audience", 1280×720.
- `US-035-AC2` — With one monitor and the option off, placement returns `none` and US-028-AC8 applies.
- `US-035-AC3` — Closing the fallback window while live acts as Stop.
- `US-035-AC4` — The fallback window shows exactly what the fullscreen audience window would show.

#### US-036 · Display changes, sleep and wake

As the host, I want the app to cope when the projector cable is pulled, so that I do not have to restart mid-event.

- `US-036-AC1` — The monitor list is polled every 2 seconds; a change re-runs placement.
- `US-036-AC2` — When the audience monitor disappears while live, Presenting state is unchanged, placement moves to `fallback window` or `none`, and the status reads "No display" if `none`.
- `US-036-AC3` — When a monitor appears while live, the audience window moves to it fullscreen and shows the same content at the same page.
- `US-036-AC4` — A simulated sequence of 20 plug and unplug changes within 10 seconds ends with exactly one audience window and the correct final placement.
- `US-036-AC5` — `[manual]` Unplug and replug the display while a slide is live on macOS and on Windows: content returns without pressing Send. Alfian.
- `US-036-AC6` — `[manual]` Close the laptop lid for 1 minute while live with an external display, reopen: the app is responsive and the audience window is on the external display. Alfian, macOS and Windows.

### H. Sunnah and screenshot

**Owns:** Sunnah surface, CSS injection, screenshot capture, selection overlay, clipboard copy.
**Depends on:** `sunnah.*` config, Content kind `image`, Send (area F), spike results (b) and (c) in `SPIKES.md`.

#### US-037 · Embedded sunnah.com

As the host, I want to search hadith inside the app without the site's clutter, so that I can find a hadith quickly.

- `US-037-AC1` — The Sunnah view loads `sunnah.url` (seed `https://sunnah.com`) in a separate web surface inside the host window, using the mechanism recorded for spike (b).
- `US-037-AC2` — After each page load, a stylesheet built from `sunnah.hideSelectors` is injected, setting each selector to not display; a unit test builds the stylesheet from a selector list, including an empty list and a selector containing quotes.
- `US-037-AC3` — Changing `sunnah.hideSelectors` in config changes what is hidden at the next page load without a rebuild.
- `US-037-AC4` — Navigation to a host not in `sunnah.allowedHosts` is blocked and logged with code `SUNNAH-NAV`.
- `US-037-AC5` — The Sunnah surface exists only while the Sunnah view is open and is never created in the audience window.
- `US-037-AC6` — If no selector matches, the full site is shown and usable; no error is raised.
- `US-037-AC7` — `[manual]` With the seeded selectors, only the search bar and results or hadith are visible, on macOS and Windows. Alfian. The selectors are recorded with the date checked.

#### US-038 · Sunnah offline and failures

As the host, I want to be told when hadith search cannot work, so that I do not wait on a blank panel.

- `US-038-AC1` — With no network, the Sunnah view shows "Hadith search needs internet. Code SUNNAH-OFFLINE." with a Retry button, instead of a blank or browser error page.
- `US-038-AC2` — A load that fails or exceeds 20 seconds shows "sunnah.com did not load. Code SUNNAH-LOAD." with Retry.
- `US-038-AC3` — Retry reloads the surface; success removes the message.
- `US-038-AC4` — A Sunnah failure does not change Presenting state.

#### US-039 · Screenshot a selected area

As the host, I want to send or copy any part of my window, so that I can show a hadith or anything else exactly as I see it.

- `US-039-AC1` — Starting a screenshot ("Send to screen" in the Sunnah view, the only start: the rail button is removed, amended 30 December 2026, Alfian) captures the host window's content first, hides the Sunnah surface if present, and shows the captured image full-window under a dimmed overlay with the hint "Drag to select · Esc to cancel".
- `US-039-AC2` — Dragging draws a selection rectangle; releasing shows Present, Copy and Cancel beside it.
- `US-039-AC3` — The cropped image's pixel size equals the selection size multiplied by the display scale factor; asserted for scale 1, 1.25, 1.5 and 2 on a fixture image.
- `US-039-AC4` — Present sends kind `image` with the crop; Copy puts the crop on the clipboard as PNG; Cancel and Esc discard it; all four restore the Sunnah surface and leave the host view as it was.
- `US-039-AC5` — A selection smaller than 10×10 px is ignored and the hint stays.
- `US-039-AC6` — The overlay and the frozen image are never part of audience state.
- `US-039-AC7` — If capture fails or permission is denied, the host sees "Could not capture the window. On Mac, allow Screen Recording for Revamp Presenter in System Settings. Code SHOT-CAPTURE." and nothing is sent.
- `US-039-AC8` — `[manual]` On macOS and on Windows: select a hadith in the Sunnah view, Present, and the audience display shows that area sharp and uncut; then Copy and paste into another app. Alfian.

### I. Settings and offline

**Owns:** Settings screen, resource list editor, offline cache, About card layout.
**Depends on:** Config file, Resource tree, fetcher from area C, monitor list from area G.

#### US-040 · Settings: display, idle screen, text size

As the maintainer, I want the display and reading defaults in one place, so that each venue is quick to set up.

- `US-040-AC1` — "Present to" lists "Auto" plus each connected monitor by name and size, and saves `display.target`.
- `US-040-AC2` — "No second display: open big window instead" saves `display.fallbackWindow`.
- `US-040-AC3` — "Idle screen" offers None, Revamp, Relite, BTB and saves `idle.screen`; the audience idle screen changes within 500 ms.
- `US-040-AC4` — "Default page text size" accepts whole numbers 100 to 260 in steps of 20; the value is saved on Enter or on leaving the field, never per keystroke (typing "1", "16", "160" saves only 160).
- `US-040-AC5` — An invalid text size (empty, 90, 165, "abc") shows "Use 100 to 260 in steps of 20" inline and the saved value is unchanged.
- `US-040-AC6` — Settings is never shown on the audience display and has no "Send to screen".
- `US-040-AC7` — Every Settings control is reachable by scrolling at a host viewport of 1024×600.

#### US-041 · Resource list editor

As the maintainer, I want to edit every label and link, so that a change on revamp.sg never needs a rebuild.

- `US-041-AC1` — The list shows every node of the resource tree, indented by level, in one scrollable list: label for all nodes, URL for `page` nodes, surah number for `quran` nodes in surah mode.
- `US-041-AC2` — Editing a label or URL saves on Enter or on leaving the field; the navigation screens show the new value without a restart.
- `US-041-AC3` — A URL that is empty or not `http`/`https` shows "Enter a full link starting with https://" inline and is not saved; a partial URL being typed is never saved.
- `US-041-AC4` — A surah number outside 1 to 114 is rejected inline and not saved.
- `US-041-AC5` — An empty label is rejected inline and not saved.
- `US-041-AC6` — "Restore default list" asks for confirmation, then replaces `resources` with the seed tree and leaves all other settings unchanged.
- `US-041-AC7` — Editing the node whose content is live does not change the live content.
- `US-041-AC8` — No screen in the app contains a resource label or URL that is not read from config; a repo test finds no seeded URL string outside the seed config file and test fixtures.

#### US-042 · Prepare for offline

As the maintainer, I want to save everything before leaving for a venue, so that bad Wi-Fi does not matter.

- `US-042-AC1` — "Prepare for offline" fetches every `page` node's URL and every slide image those pages reference, and stores them in the cache.
- `US-042-AC2` — Progress shows "n of total" and the name of the item in progress; a Cancel button stops after the current item.
- `US-042-AC3` — Each item is written to a temporary file and renamed on success; a failed or cancelled item leaves its previous cached copy intact.
- `US-042-AC4` — At the end, a summary lists saved items and failed items with the URL and error code for each failure.
- `US-042-AC5` — The Settings card shows "Last prepared: date and time, n pages, n images, size".
- `US-042-AC6` — Editing a URL while preparation runs does not corrupt the cache; the edited item is marked "not saved" in the summary.
- `US-042-AC7` — Pressing the button while a run is in progress does not start a second run.
- `US-042-AC8` — Running with no network ends with every item failed with code `PAGE-OFFLINE` and no cached copy removed.

#### US-043 · Cached pages

As the host, I want saved pages to open instantly and still pick up changes, so that I get speed and freshness.

- `US-043-AC1` — Opening a `page` node with a cached copy shows the cached copy at once and fetches a fresh copy in the background.
- `US-043-AC2` — When the fresh copy differs, the cache is replaced and the host view updates; the live content does not change.
- `US-043-AC3` — When the background fetch fails, the cached copy stays, and the view shows "Saved copy from date" using the stored fetch date.
- `US-043-AC4` — Opening a page with no cached copy fetches it, shows it and caches it.
- `US-043-AC5` — Slide images are served from the cache when present; with network blocked and a prepared cache, all 9 slides of the fixture page display.
- `US-043-AC6` — Cache entries are keyed by URL; changing a node's URL does not show the old URL's content.

### J. Lifecycle and updates

**Owns:** installer configuration, updater, update banner, About card logic, single-instance guard, quit handling.
**Depends on:** `updates.checkOnStart`, Presenting state (read), Error format, spike (f).

#### US-044 · Windows installer and first launch

As the maintainer, I want one installer file from CI, so that I can set up an event laptop without a build machine.

- `US-044-AC1` — The Windows build job produces one `.exe` installer named with the version, for example `Revamp-Presenter_0.1.0_x64-setup.exe`.
- `US-044-AC2` — The version in the installer name, the About card and the update feed come from one source value; a test bumps the version in a temporary copy of the project and asserts all three change, without hard-coding the current version.
- `US-044-AC3` — The app's resources include the three data files, the notice, the logos and the fonts; a test lists the bundle resources and asserts each is present.
- `US-044-AC4` — `[manual]` On a Windows 10 or 11 laptop, the installer runs after "More info" then "Run anyway" on the SmartScreen prompt, installs without administrator rights, and adds a Start menu entry. Alfian.
- `US-044-AC5` — `[manual]` First launch on Windows opens Home with seed settings; the Quran view shows 1:1. Alfian.
- `US-044-AC6` — `[manual]` Alfian records the Windows version (`winver`) of each event laptop in the setup guide before first use.

#### US-045 · Update check when the app opens

As the maintainer, I want the app to tell me when a newer version exists, so that event laptops do not fall behind.

- `US-045-AC1` — When the host window opens and `updates.checkOnStart` is true, the app requests the update feed once, in the background; the UI is usable before the check finishes.
- `US-045-AC2` — If the feed's version is higher than the running version (compared as three numbers, so 0.10.0 is higher than 0.9.0), the host window shows a banner "Version X is available" with "Install and restart" and "Later".
- `US-045-AC3` — If the feed's version is equal or lower, or the feed is malformed, no banner is shown.
- `US-045-AC4` — If the check fails or exceeds 10 seconds (offline, DNS, HTTP error), no dialog or banner appears, one log line with code `UPDATE-CHECK` is written, and the app works normally.
- `US-045-AC5` — The banner is never part of audience state.
- `US-045-AC6` — "Later" hides the banner until the next app start.
- `US-045-AC7` — With `updates.checkOnStart` false, no request is made at start; "Check for updates" in the About card runs the same check on demand and reports "You have the latest version", "Version X is available" or "Could not check. Code UPDATE-CHECK."
- `US-045-AC8` — The About card shows the running version.
- `US-045-AC9` — Tests use fixture feed files with fixed versions (for example running 1.4.0 against feeds 1.4.0, 1.4.1, 1.10.0, 1.3.9 and a malformed file), not the project's current version.

#### US-046 · Install an update without losing data

As the maintainer, I want an update to keep my settings, so that updating before an event is safe.

- `US-046-AC1` — "Install and restart" is disabled while `audience` is `live` or `black`, with the text "Stop presenting to update".
- `US-046-AC2` — The download shows progress; a failed or interrupted download leaves the installed version working and shows "Update could not be downloaded. Code UPDATE-DOWNLOAD."
- `US-046-AC3` — An update file whose signature does not verify against the app's public key is not installed; the host sees "Update failed its safety check. Code UPDATE-SIGNATURE."
- `US-046-AC4` — The updater private key appears in no repo file, log or workflow output; the workflow reads it only from a secret.
- `US-046-AC5` — `[manual]` On Windows, updating from a test version 0.0.1 to 0.0.2 through the banner restarts into 0.0.2 with settings, chosen PDFs, cache, last juz and bookmark unchanged. Alfian, before first release.
- `US-046-AC6` — `[manual]` On Windows, running a newer installer by hand over an older install keeps the same data. Alfian.
- `US-046-AC7` — On macOS, the banner offers "Install and restart" with the same rules as Windows (AC1 to AC3). Amended 14 December 2026 (Alfian: "get the remote update done for both windows and mac"); was: the banner shows "Version X is available" with no install button.
- `US-046-AC8` — `[manual]` On an Apple Silicon Mac, updating from an installed version through the banner restarts into the new version with settings and data unchanged. Alfian. Added 14 December 2026 (Alfian: "get the remote update done for both windows and mac").

#### US-047 · Quit, single instance, uninstall

As the host, I want the app to close cleanly and never run twice, so that there is one audience window and no confusion.

- `US-047-AC1` — Closing the host window while idle quits the app and closes the audience window.
- `US-047-AC2` — Closing the host window while live or black asks "A presentation is live. Quit anyway?"; Cancel keeps everything as it was.
- `US-047-AC3` — Starting the app while it is already running focuses the existing host window and creates no second process or audience window. `[manual]` on macOS and Windows, Alfian.
- `US-047-AC4` — The fullscreen audience window has no close control; it closes only through Stop-and-quit, display removal, or app exit.
- `US-047-AC5` — `[manual]` Uninstalling from Windows "Installed apps" removes the program and Start menu entry; reinstalling afterwards starts with the previous settings unless app data was deleted. Alfian.
- `US-047-AC6` — After a forced kill while live, the next start opens idle with no live content and the saved config intact.

#### US-048 · macOS development build

As the maintainer, I want to run and test on my Mac first, so that most problems are caught before the Windows build.

- `US-048-AC1` — The setup guide gives the commands to run the app in development mode and to make a local macOS build, one command per step with expected output.
- `US-048-AC2` — No source file branches on the OS except in the files listed in `docs/PLATFORM.md`; a repo test searches for OS checks outside that list.
- `US-048-AC3` — `[manual]` The local macOS build opens, shows Home, and sends the fixture slides to a second display. Alfian, after the presenting session.

### K. Tablet displays

Added 12 December 2026 (Alfian). Tablets on the same local network show what the audience display shows. The app sends the presenting state; each tablet draws it with the audience renderer.

**Owns:** the tablet server, the live stream, the image route, the name announcement, the tablet page, the Tablet displays settings card with its QR code, `docs/TABLETS.md`.
**Depends on:** Presenting state (read only), the audience renderer from area F (reused, never copied), Config file, Error format, the settings card registry, the audience window from area G (its size, read only).

#### US-050 · Tablet server

As the host, I want the app itself to serve the audience picture on the local network, so that tablets need no screen-share software.

- `US-050-AC1` — With tablet displays off (the default), the app has no listening network socket: a connection to `remote.port` on the laptop is refused.
- `US-050-AC2` — Turning tablet displays on starts the server on `remote.port` on every IPv4 interface within 2 seconds; turning them off closes the socket and every open stream within 2 seconds.
- `US-050-AC3` — `GET /` returns the tablet page. The page and everything it loads (scripts, styles, fonts, logos) come from the app's production bundle through this server: with every other host blocked, the page finishes loading with no failed request.
- `US-050-AC4` — The server answers only `GET` and `HEAD`; any other method returns 405. No request changes the presenting state, the config or any file: after `POST`, `PUT` and `DELETE` requests with bodies to every route, all three are unchanged.
- `US-050-AC5` — An unknown path returns 404. A path containing `..`, `%2e%2e`, a backslash or an absolute file path returns 404 and never a file from outside the bundle. `/index.html` and `/audience.html` (the host and audience pages) return 404.
- `US-050-AC6` — Every response carries `X-Content-Type-Options: nosniff`. The tablet page carries a Content-Security-Policy that allows scripts, styles, fonts and connections from its own origin only, and images from its own origin, `data:` and `blob:`. The policy text lives in one module.
- `US-050-AC7` — When the port cannot be opened, the server does not start, the remote status reports not running with `REMOTE-PORT`, and the host and audience windows work as before.
- `US-050-AC8` — Starting and stopping the server is refused from every window except the host window, and the audience page's bridge has no method for it.
- `US-050-AC9` — A request line longer than 8 KB, or a request whose headers are not finished within 5 seconds, is closed; other tablets keep receiving the stream meanwhile.
- `US-050-AC10` — `[manual]` On Windows, turning tablet displays on for the first time shows the firewall question once; after "Allow", a tablet on the same network opens the page. Alfian, on the Windows laptop.

#### US-051 · Live stream and images

As an audience member holding a tablet, I want the tablet to change at the same moment as the main screen, so that I can follow along.

- `US-051-AC1` — `GET /stream` answers with `text/event-stream`. The first event is the current remote view, sent on connect without waiting for a change, with `view` null when nothing has been published yet.
- `US-051-AC2` — Every published state reaches every connected client, in the order published. A client on the same machine receives it within 250 ms of the publish.
- `US-051-AC3` — Every string value in the published state that is a `data:image/` URL is replaced by `/asset/<id>`, where `<id>` is the lowercase hex SHA-256 of the image bytes. `GET /asset/<id>` returns exactly those bytes with the URL's media type and `Cache-Control: public, max-age=31536000, immutable`. In a `slides` view, every string of `payload.images` and `payload.sources` that is an http or https address is also replaced by `/asset/<id>`, where `<id>` is the lowercase hex SHA-256 of the address; the laptop fetches that image (its offline copy first) after the publish, never because a tablet asked, and `GET /asset/<id>` returns its bytes with the fetched media type and the same `Cache-Control`, or 404 when the fetch fails (amended 13 December 2026, Alfian: slides not saved for offline now reach tablets with no internet).
- `US-051-AC4` — No stream event carries image bytes: for a fixture PDF of 3 pages, no event contains `data:image/`, and turning a page sends an event that names the same three `/asset/` paths.
- `US-051-AC5` — Every other value is delivered unchanged. Verse `arabic` and `translation` strings and the sanitised HTML string in the stream are equal, character for character, to the published ones (Text rule).
- `US-051-AC6` — The server keeps the images of the latest published state only. An id that was never published, or that belongs only to an earlier state, returns 404.
- `US-051-AC7` — Every event carries `stage`: the audience window's inner size in CSS pixels at that publish, or null when there is no audience window.
- `US-051-AC8` — After 1 second with nothing to send, the server sends a keep-alive line, so about every second while a stream is open (clock injectable) (amended 13 December 2026, Alfian: was 15 seconds; the steady small traffic keeps a tablet's Wi-Fi awake between page turns). A client that accepts no data for 10 seconds is dropped. A client that has stopped reading does not delay the others: with one stalled client, another still receives a publish within 250 ms.
- `US-051-AC9` — At most 16 streams are open at once; the next one is answered 503. When one closes, a new one is accepted.
- `US-051-AC10` — The remote status `clients` equals the number of open streams within 2 seconds of a tablet joining or leaving.

#### US-052 · Tablet page

As an audience member, I want the tablet to show the same picture as the main screen, sharp, with nothing else on it, and with nobody having to touch it during the session.

- `US-052-AC1` — The tablet page draws the view with the audience window's own renderer component, not a copy. For a fixture of each content kind, of idle with each `idle.screen` value and of black, with the browser viewport equal to the stage, a screenshot of the tablet page and one of the audience page differ in at most 0.1% of pixels.
- `US-052-AC2` — The picture is laid out at the stage size and scaled as one piece to the largest size that fits the screen, centred, on black. With a 1920×1080 stage at viewports 1280×800, 800×1280, 2000×1200 and 1024×600, the picture keeps 16:9 within 1 pixel, touches two opposite edges of the screen and is centred.
- `US-052-AC3` — For the same quran view and stage, each of those viewports shows the same verses on the page as the audience window, with the same line breaks.
- `US-052-AC4` — Text is drawn by the tablet's browser at the tablet's own resolution: the picture is DOM text and the original image files, never a canvas, a video or a screenshot of another screen.
- `US-052-AC5` — When `stage` is null the page uses the reference size ("Shared contracts").
- `US-052-AC6` — Rotating or resizing the screen re-fits the picture within 500 ms with no reload and no new stream connection.
- `US-052-AC7` — The page background is `#000000` in every state. Before the first event, and while `view` is null, the screen is solid black.
- `US-052-AC8` — A change arrives on screen within 250 ms of its event. For `slides` and `pdf`, the images one page before and one page after the current one are requested as soon as a page is shown, so a page turn does not wait for a download.
- `US-052-AC9` — When the connection is lost the last picture stays. The page retries every 2 seconds (timer injectable) without limit and without a touch; after the server is back it shows the current state within 1 second of reconnecting.
- `US-052-AC10` — After 5 seconds without a connection a small grey mark appears in the bottom-right corner of the screen and nothing else changes; it disappears on reconnect.
- `US-052-AC11` — When an event's `build` differs from the build the page was loaded with, the page reloads itself, at most once every 60 seconds.
- `US-052-AC12` — The page shows no cursor, scrollbar, text selection, context menu or focus ring, and pinch does not zoom. No touch, key or wheel input sends a request or changes the picture. (Amended 13 December 2026, Alfian: "double-tap does not zoom" moved to US-052-AC15, because no headless browser can perform a zooming double tap.)
- `US-052-AC13` — The first touch asks the browser for full screen (a browser only allows it after a touch). Nothing visible is added for this.
- `US-052-AC14` — The built tablet page uses no browser feature newer than the 8.5 baseline (built-output scan), and each browser feature the stream and the scaling rely on has a contract test that passes in Chromium and WebKit.
- `US-052-AC15` — `[manual]` On a real tablet beside the main screen, 20 page turns show no delay that the eye can see, and a double tap on the page does not zoom it. The tablet's model, Android version and Chrome version are recorded. Alfian. (Double tap added 13 December 2026, Alfian, from US-052-AC12.)
- `US-052-AC16` — `[manual]` Five tablets stay connected and awake for 60 minutes with "Stay awake" on and the charger in; none shows the grey mark. Alfian.

#### US-053 · Tablet displays settings

As the maintainer, I want one switch and the address to type, so that setting up at a venue takes a minute.

- `US-053-AC1` — Settings has a "Tablet displays" card with a switch that saves `remote.enabled` and starts or stops the server. When the app opens with `remote.enabled` true, the server starts without Settings being opened.
- `US-053-AC2` — While running, the card lists one address per network the laptop is on, written `http://<address>:<port>/`, as selectable text, and "N tablets connected", updated within 2 seconds.
- `US-053-AC3` — With no network, the card shows "This laptop is not on a network. Code REMOTE-NO-NETWORK." The list is refreshed at least every 5 seconds, so the address appears once the laptop joins one.
- `US-053-AC4` — The port field accepts whole numbers 1024 to 65535 and saves on Enter or on leaving the field. Any other entry (empty, 80, 70000, "abc") shows "Use a number from 1024 to 65535" inline and the saved value is unchanged. A new port while running moves the server to it within 2 seconds.
- `US-053-AC5` — When the server reports `REMOTE-PORT` the card shows "Tablet displays could not start: port N is used by another program. Code REMOTE-PORT." and no address.
- `US-053-AC6` — A config file of the previous version gains `remote` with the defaults on first load; every other key is unchanged (frozen fixture file).
- `US-053-AC7` — The card is reachable by scrolling at a host viewport of 1024×600, and is never shown on the audience display or a tablet.
- `US-053-AC8` — Turning tablet displays on or off, or changing the port, while live changes neither the presenting state nor the audience window.

#### US-054 · Presenting to tablets without a display

As the host, I want to present to tablets when no projector is connected, so that a small room needs only the laptop and the tablets.

- `US-054-AC1` — With tablet displays running and no audience window possible (no second display and `display.fallbackWindow` off), Send makes the content live, whether or not a tablet is connected.
- `US-054-AC2` — In that situation the status text reads "Tablets only" where US-032-AC1 would read "No display".
- `US-054-AC3` — With tablet displays off, US-028-AC8 is unchanged: the `DISPLAY-NONE` message, state stays `idle`.
- `US-054-AC4` — With no audience window, Quran paging uses the reference size, and the tablet page shows the same verses per page as the host's page list.

#### US-055 · Tablet setup guide

As a volunteer, I want written steps, so that I can set the tablets up without the maintainer.

- `US-055-AC1` — `docs/TABLETS.md` gives the steps, one action per step with what the person should see: turn tablet displays on, scan the code or type the name address on the tablet, save it to the home screen, set "Stay awake", tap once for full screen, and what to do for a blocked network, the firewall question, a changed address and the grey mark. A repo test checks that the port and every `REMOTE-` code named in the guide match the code.
- `US-055-AC2` — `[manual]` A volunteer who has not seen the app sets up one tablet from the guide alone. Alfian.

#### US-056 · Find the laptop by name

As a volunteer, I want one address that works at every venue, so that the tablets' saved bookmark never has to be changed.

- `US-056-AC1` — While the server runs, the app announces `<remote.name>.local` with the laptop's IPv4 addresses and an `_http._tcp` service on `remote.port`. Turning tablet displays off, or changing the name or the port, withdraws the old announcement and makes the new one within 2 seconds.
- `US-056-AC2` — When the name cannot be announced, the server still runs, and the remote status reports `name` none with `REMOTE-NAME`.
- `US-056-AC3` — The name field accepts 1 to 32 lowercase letters, digits or hyphens, not starting or ending with a hyphen, and saves on Enter or on leaving the field. Any other entry (empty, "My Laptop", "-a", 33 letters) shows "Use lowercase letters, numbers and hyphens" inline and the saved value is unchanged.
- `US-056-AC4` — The card lists the name address first, marked as the one to save on the tablets, then the number addresses. With `REMOTE-NAME` it lists the number addresses only and shows "The name address is not available here. Use a number address. Code REMOTE-NAME."
- `US-056-AC5` — `[manual]` A tablet opens the name address. After the laptop is given a different number address (another network, or the router restarted), the same bookmark opens the page with nothing changed on the tablet. The tablet's Android version is recorded. Alfian.

#### US-057 · QR code for the address

As a volunteer, I want to point the tablet's camera at the laptop, so that I do not type an address.

- `US-057-AC1` — While running, the card shows a QR code that decodes to exactly the name address, or to the first number address when there is no name address.
- `US-057-AC2` — Pressing any listed address makes the QR code decode to that address; the pressed address is marked.
- `US-057-AC3` — The QR code is drawn inside the app with no network request, dark on white with a clear margin of at least 4 modules, at least 240 CSS pixels wide. It is never shown on the audience display or a tablet, except when the host presses "Show on screen" beside it: that sends the code of the chosen address, with the address under it, as an `image` through the normal Send, so Stop, Black and the next Send take it off (amended 13 December 2026, Alfian).

### L. Rail menus and the website list

Added 30 December 2026 (Alfian).

**Owns:** the Mawlid menu, the PDFs page, reading the website's resource list.
**Depends on:** Resource tree, Config file, `pdf.slots`, the PDF store, Content kind `pdf`, Error format.

#### US-058 · Mawlid menu

As the host, I want the mawlid recitations in one rail menu, each split into its parts, so that I can go straight to the part being recited.

- `US-058-AC1` — Rail Mawlid opens a hub with "Dhiya ul Lami", "Hadrah Basaudan" and "Madā'iḥ Ramaḍāniyyah" (the website's madaih page) (amended 31 December 2026, Alfian).
- `US-058-AC2` — Dhiya ul Lami opens the same page as RECHARGE, with its sections (amended 31 December 2026: it left Resources).
- `US-058-AC3` — Hadrah Basaudan opens the PDF chosen for its slot, or, with none chosen, the one packed with the app; Settings then shows "Comes with the app" for the slot. If the packed PDF cannot be read the view shows `PDF-MISSING` and Send is unavailable.
- `US-058-AC4` — A PDF's own top-level bookmarks are shown as section buttons above its slide; a button goes to its section's first page. When the only top-level bookmark holds others, those are the sections. With fewer than 2 or more than 40 sections there are no buttons.
- `US-058-AC5` — Sections written in the config for a slot are used in place of the PDF's bookmarks.
- `US-058-AC6` — A config file of version 4 gains the two rail entries, the Mawlid menu and `site`; every other value is kept.
- `US-058-AC7` — A config file of version 5 gains the madaih in its Mawlid menu, unless that menu is gone or already has the page.
- `US-058-AC8` — The madaih page has its five parts as section buttons: Madā'iḥ, Witriyyah, Fazzāziyyah, Qawāfī, Yā Khoyro Man Dufinat, each at the slide with that title (added 31 December 2026, Alfian).

#### US-059 · PDFs page

As the host, I want to choose a PDF sent at the last minute and present it, so that I do not have to file it as a qasidah.

- `US-059-AC1` — Rail PDFs has one button to choose a PDF. The chosen PDF is copied into the app and opened at once, titled with its file name without ".pdf", ready for "Send to screen".
- `US-059-AC2` — Earlier PDFs are listed below, newest first, and open again. They are not in the Qasidah grid, and a new one never takes a file name in use there.
- `US-059-AC3` — Remove asks once, then deletes the entry and its copy.
- `US-059-AC4` — A file that is not a PDF shows `PDF-INVALID`; a copy that fails shows `UPLOAD-ADD`. Nothing is added.

#### US-060 · Resources list follows the website

As the maintainer, I want the Resources list to follow revamp.sg/resources, so that I update one place only.

- `US-060-AC1` — A page added on the site in a followed section is added to the list in the same group and place; a new heading becomes a new group.
- `US-060-AC2` — A page renamed on the site is renamed. A label or link changed in Settings stays.
- `US-060-AC3` — A page removed from the site is removed, with a group it leaves empty.
- `US-060-AC4` — Only the sections in `site.sections` are read. Addresses in `site.exclude`, files, other websites and empty links are left out.
- `US-060-AC5` — A page with a followed section missing or empty, or with more than half of the known pages gone, changes nothing.
- `US-060-AC6` — Opening Resources shows the saved list at once, reads the site, then shows and saves what changed. When the site cannot be read the saved list stays and the view says so with `RESOURCES-SYNC`.
- `US-060-AC7` — "Prepare for offline" reads the site first, so new pages are saved too.

#### US-061 · Qasidahs from the website

As the host, I want the qasidahs that are on revamp.sg but not in the bundled PDF, so that none is missing from the Qasidah view.

- `US-061-AC1` — The Qasidah grid shows, after the bundled qasidahs, those of revamp.sg/qasaid that the bundled PDF lacks, tagged "Website". The search finds them, and ignores hyphens.
- `US-061-AC2` — One whose page has slides opens as slides; one without opens as text.
- `US-061-AC3` — Opening Qasidah shows the saved ones at once, reads the site, then shows and saves what changed. When the site cannot be read the saved ones stay and the view says so with `RESOURCES-SYNC`.
- `US-061-AC4` — A website qasidah that a release's bundled PDF holds is left out, also on a laptop whose saved list has it.
- `US-061-AC5` — A page without its list of links changes nothing.
- `US-061-AC6` — "Prepare for offline" saves them too.
- `US-061-AC7` — A config file of version 5 gains this list and the group of US-062; every other value is kept.

#### US-062 · Ramadan qasidahs in Resources

As the host, I want the Ramadan qasidahs together in Resources, so that I find them in the season.

- `US-062-AC1` — The Ramaḍān tab of Resources has the group "Qasidahs for Ramaḍān" (amended 31 December 2026, Alfian), with the pages of revamp.sg/ramadhan-qasaid in its order.
- `US-062-AC2` — Reading the Resources page does not change this group.
- `US-062-AC3` — Opening Resources reads the Ramadan page too, by the rules of US-060.
- `US-062-AC4` — The Ramaḍān tab holds Ramaḍān Gems, then "Intentions for Ramaḍān" with the website's four intentions, then the qasidahs (added 31 December 2026, Alfian).
- `US-062-AC5` — The intentions follow the "Intentions" heading of revamp.sg/ramadan-gems, by the rules of US-060; without that heading nothing changes.

#### US-063 · Update from the website

As the maintainer, I want one button that reads the website, so that I can see what is new without opening each view.

- `US-063-AC1` — Settings has a tab per subject: Display (Settings opens on it), Tablets, Slide PDFs, Resource links, Website (this card and Prepare for offline) and About. Every card is on one tab (amended 31 December 2026, Alfian).
- `US-063-AC2` — "Check the website now" reads every page a list follows, saves what changed and names what was added, renamed and removed, by list. With no change it says so.
- `US-063-AC3` — A page that cannot be read is named with `RESOURCES-SYNC`; the other lists are still updated.
- `US-063-AC4` — The button is off while reading and when the settings are read-only.
- `US-063-AC5` — "Open Settings" on a PDF item with no PDF opens the Slide PDFs tab.

#### US-064 · Resources in tabs

As the host, I want each kind of resource on its own tab, so that I do not scroll one long list.

- `US-064-AC1` — Resources shows one tab per group (Du'ā`, Ażkār & Wird, and so on), all in sight, and only the open tab's items. A group inside a group is a heading.
- `US-064-AC2` — Back from an item returns to the tab it was opened from. The rail entry opens the first tab.
- `US-064-AC3` — Items directly in a section, or in the list, have a tab with that section's or list's name, so none is hidden.
- `US-064-AC4` — Mawlid is not in Resources; its rail entry has it.
- `US-064-AC5` — A config file of version 6 gets this list and the madaih sections; every edited label and link is kept.

