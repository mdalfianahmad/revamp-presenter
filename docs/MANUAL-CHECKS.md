# Manual checks

Every check only a person can do. Alfian runs these at the build point (PRD 9.5), on his Mac first, then on a Windows laptop. Sessions append exact steps under each item as they build the feature. A session never marks one of these passed.

Result column: write Pass or Fail and the date.

## From session 1: Foundation, harness, CI and spikes

| ID | Check | Result |
|---|---|---|
| US-001-AC5 | On macOS, launching the built app shows both windows. Alfian, after session 1. | |
| US-001-AC6 | On Windows, launching the installed app shows both windows. Alfian, after the first Windows build. | |
| US-005-AC1 | `SPIKES.md` has one entry per spike (a) to (f) with: what was tried, the result, the decision, and what remains `[manual]`. (now automated, see tests/repo/us-005-spikes.test.ts) | |
| US-005-AC2 | Spike (a) records the HTTP status and content type of `https://www.revamp.sg/doa-before-studying?format=json` as fetched from the session, and saves one HTML and (if available) one JSON response as test fixtures; if the session's network cannot reach the site, the entry says so and names the step for Alfian to capture the fixtures. (now automated, see tests/repo/us-005-spikes.test.ts) | |
| US-005-AC6 | Alfian runs the scripts for (b), (c), (d) on his Mac at the build point and records pass or fail per step. | |

Steps (added by session 1):

- US-001-AC5 (macOS): 1. Install Rust (https://rustup.rs), Xcode command line tools and Node 22. 2. In the repo: `npm ci`. 3. `npx tauri build --bundles app`. 4. Open `src-tauri/target/release/bundle/macos/Revamp Presenter.app` (right-click, Open, the first time: it is unsigned). 5. Pass if two windows appear: "Revamp Presenter" showing Home, and a black audience window showing the Revamp logo and "REVAMP.SG". 6. Pass only if the audience window has no buttons or inputs. (Session 9 replaces steps 1 to 3 with `docs/DEV-MAC.md`.)
- US-001-AC6 (Windows): 1. Open the latest successful "build-windows" run in GitHub Actions (tag `v*.*.*` or "Run workflow"). 2. Download the artefact `revamp-presenter-windows-installer` and unzip it. 3. Run the `.exe` ("More info", "Run anyway"). 4. Start Revamp Presenter from the Start menu. 5. Pass if two windows appear: "Revamp Presenter" showing Home, and the black audience window with the Revamp logo and "REVAMP.SG".
- US-005-AC1: open `SPIKES.md`; pass if each of the six entries (a) to (f) has "What was tried", "Result", "Decision" (or "Chosen mechanism" and "Fallback" for (b)) and "Remains [manual]".
- US-005-AC2: open the spike (a) entry in `SPIKES.md`; pass if it states HTTP status 200 and content type `application/json;charset=utf-8` for `?format=json`, and both fixtures it names exist under `tests/fixtures/revamp/`. To refresh them: `sh spikes/a-revamp-fetch/fetch.sh /tmp/revamp-fetch`, compare status and content type, and copy the bodies over the fixtures only if the page changed on purpose.
- US-005-AC6: run the macOS scripts at the end of spikes (b), (c) and (d) in `SPIKES.md`, step by step; write Pass or Fail per step here with the date.

## From session 2: Config store, logging, navigation and resource editor

| ID | Check | Result |
|---|---|---|
| US-003-AC5 | "Open log folder" in the About card opens the log folder in the OS file manager. on macOS and Windows, Alfian. | |
| US-007-AC5 | The three logos are legible and not cropped at 1280×800. Alfian, by eye, on macOS. | |

## From session 3: Presenting core: send, control bar, keyboard, audience renderer

| ID | Check | Result |
|---|---|---|
| US-033-AC7 | The idle logo looks right on a real second display for each of the three logos. Alfian, on macOS. | |

- US-033-AC7 (macOS, steps added by session 3): 1. Connect a second display as an extended desktop. 2. Start the app (`docs/DEV-MAC.md` once session 9 lands; until then `npx tauri dev`). 3. Move the audience window to the second display (session 4 places it there automatically once merged). 4. In Settings, set the idle screen to Revamp (session 4's Display card; until then edit `idle.screen` in `config.json` and restart). 5. Pass if the second display is black with the Revamp logo centred on a cream plate, the logo sharp, not cropped and not stretched, with no cursor, scrollbar or other element visible. 6. Repeat steps 4 and 5 for Relite and BTB. 7. Set the idle screen to None: pass if the display is solid black.

## From session 4: Displays: detection, placement, fallback, display settings

| ID | Check | Result |
|---|---|---|
| US-034-AC5 | On macOS with an external display, the audience window fills that display with no title bar, menu bar or dock. Alfian. | |
| US-034-AC6 | On Windows with an external display in Extend mode, the audience window fills that display with no title bar or taskbar. Alfian. | |
| US-036-AC5 | Unplug and replug the display while a slide is live on macOS and on Windows: content returns without pressing Send. Alfian. | |
| US-036-AC6 | Close the laptop lid for 1 minute while live with an external display, reopen: the app is responsive and the audience window is on the external display. Alfian, macOS and Windows. | |

Steps (added by session 4). The app must be a real build with an external display attached (`docs/DEV-MAC.md` once session 9 lands; until then `npx tauri dev` on the Mac, the installed app on Windows). Note: the displays code is mounted in the host window by one line in `src/app/shell/ShellApp.tsx` (see NOTES.md, session 4, "Not wired"); check that this line is in before running these.

- US-034-AC5 (macOS): 1. Connect an external display as an extended desktop (not mirrored). 2. Start the app. 3. Pass if the audience window appears on the external display and fills all of it: no title bar, no menu bar, no dock, no border. 4. Pass only if the laptop screen still shows the host window normally and no new Space was created (three-finger swipe). 5. In Settings, Display, set "Present to" to the laptop display and back to Auto: the audience window follows within about 2 seconds each time and never covers the host window.
- US-034-AC6 (Windows): 1. Connect an external display; press Windows+P and choose Extend. 2. Start the app. 3. Pass if the audience window fills the external display with no title bar and no taskbar. 4. Pass only if the laptop screen still shows the host window and its taskbar. 5. Set "Present to" to the laptop display and back to Auto: the window follows within about 2 seconds and never covers the host window.
- US-036-AC5 (macOS and Windows): 1. With the external display attached, open any slides item, press "Send to screen", press Next twice so a later slide is showing. 2. Unplug the display cable. 3. Pass if the host window still says Live, the control bar is unchanged, and a 1280x720 window titled "Revamp Presenter: Audience" shows the same slide (with "No second display: open big window instead" on). 4. Plug the cable back in. 5. Pass if, within about 2 seconds and without pressing Send, the external display shows the same slide fullscreen again and the big window is gone. 6. Repeat with the option turned off: after unplugging, the status reads "No display" and no audience window is open; after plugging back, the same slide returns without pressing Send. 7. While the big window is open and live, close it with its close button: pass if presenting stops (status "Display ready", idle screen).
- US-036-AC6 (macOS and Windows): 1. With the external display attached and a slide live, close the laptop lid and wait 1 minute (set the OS not to sleep on lid close if needed, or let it sleep). 2. Open the lid. 3. Pass if the app is responsive (click Home), the audience window is on the external display fullscreen with the same slide, and exactly one audience window exists (no second big window on the laptop screen). 4. Pass only if the host window is still on the laptop screen.

## From session 5: Resource pages, sanitiser, slide viewer and PDFs

| ID | Check | Result |
|---|---|---|
| US-016-AC5 | The OS file dialog opens filtered to `.pdf`. on macOS and Windows, Alfian. | |
| US-017-AC6 | A real REMIND PDF shows every page with no missing text or images in the built macOS app and the installed Windows app. Alfian. | |

Steps (added by session 5):

- US-016-AC5 (macOS and Windows): 1. Start the built app. 2. Open Settings (rail). 3. In "Your slide PDFs", press "Choose…" on "REMIND slides". 4. Pass if the OS file dialog opens and shows only PDF files (macOS: other files greyed out; Windows: the file-type box reads a PDF filter, other files hidden). 5. Pick a PDF: pass if the row then shows its name and today's date. 6. Press "Choose…" again and cancel the dialog: pass if the row is unchanged and no message appears.
- US-017-AC6 (macOS and Windows): 1. In Settings, choose this week's real REMIND PDF for "REMIND slides". 2. Home, REVAMP, REMIND. 3. Step through every page with Next. 4. Pass if every page shows all its text (including Arabic) and every image, with black bars only at the sides or top and bottom, never cropped. 5. Press "Send to screen" and step through again on the audience display: pass if each page matches the host. 6. Note the PDF's page count and file size in the Result column. If a page is blank or missing text, write its number (pdf.js may need font or image-decoder data this build does not bundle; NOTES "Decisions for Alfian").

## From session 7: Quran view, paging, bookmark and credits

| ID | Check | Result |
|---|---|---|
| US-025-AC8 | On a real projector, Arabic and English are readable from the back of the room at default scale. Alfian, at the venue. | |

## From session 8: Embedded sunnah.com and screenshot

| ID | Check | Result |
|---|---|---|
| US-037-AC7 | With the seeded selectors, only the search bar and results or hadith are visible, on macOS and Windows. Alfian. The selectors are recorded with the date checked. | |
| US-039-AC8 | On macOS and on Windows: select a hadith in the Sunnah view, Present, and the audience display shows that area sharp and uncut; then Copy and paste into another app. Alfian. | |

## From session 9: Installer, update check, quit handling and release

| ID | Check | Result |
|---|---|---|
| US-044-AC4 | On a Windows 10 or 11 laptop, the installer runs after "More info" then "Run anyway" on the SmartScreen prompt, installs without administrator rights, and adds a Start menu entry. Alfian. | |
| US-044-AC5 | First launch on Windows opens Home with seed settings; the Quran view shows 1:1. Alfian. | |
| US-044-AC6 | Alfian records the Windows version (`winver`) of each event laptop in the setup guide before first use. | |
| US-046-AC5 | On Windows, updating from a test version 0.0.1 to 0.0.2 through the banner restarts into 0.0.2 with settings, chosen PDFs, cache, last juz and bookmark unchanged. Alfian, before first release. | |
| US-046-AC6 | On Windows, running a newer installer by hand over an older install keeps the same data. Alfian. | |
| US-047-AC3 | Starting the app while it is already running focuses the existing host window and creates no second process or audience window. on macOS and Windows, Alfian. | |
| US-047-AC5 | Uninstalling from Windows "Installed apps" removes the program and Start menu entry; reinstalling afterwards starts with the previous settings unless app data was deleted. Alfian. | |
| US-048-AC3 | The local macOS build opens, shows Home, and sends the fixture slides to a second display. Alfian, after the presenting session. | |

## From session 11: offline slide images on the audience screen

US-043-AC5 is automated, the audience window included (`src-tauri/tests/us_043_audience_offline.rs` on the real Linux runtime under Xvfb; `tests/browser/us-043-audience-cache.spec.ts` in Chromium and WebKit). What only a person can see is the installed app on Windows (WebView2) and macOS (WKWebView) with a real second display and no network. Supplementary check, not a `[manual]` criterion:

| ID | Check | Result |
|---|---|---|
| US-043-AC5 (audience window, installed app) | With no network and a prepared cache, every slide of a READ slides item shows on the second display. Alfian, on the Mac and on a Windows laptop. | |

## From the PRD's success metrics (section 7)

| Check | Result |
|---|---|
| Full READ run-through: the audience display never shows a menu, Settings, the host's private view or site chrome | |
| A new volunteer runs a full READ itinerary after a 10-minute walkthrough | |
| Cached page or Quran content appears within 1 second of the click | |
| "Send to screen" is visible on the audience display within 500 ms for cached content | |

## Step-by-step scripts

Sessions add numbered steps here, grouped by criterion ID.

### From session 2 (steps)

- US-003-AC5 (macOS): 1. Build and open the app (`docs/DEV-MAC.md`). 2. Settings, About card, press "Open log folder". 3. Pass if Finder opens a folder named like the app's log folder (`~/Library/Logs/sg.revamp.presenter`). 4. Trigger an error first if the folder looks empty (for example quit, replace the contents of `config.json` with the word garbage, and start the app again: it shows the CONFIG-CORRUPT message) and check `revamp.log` has a line starting with a timestamp and a code. Write Pass or Fail and the date in the table above.
- US-003-AC5 (Windows): 1. Install the app from the release installer. 2. Settings, About card, press "Open log folder". 3. Pass if File Explorer opens a folder under `%LOCALAPPDATA%\sg.revamp.presenter\logs`. 4. Check `revamp.log` exists once any error has been shown. Write Pass or Fail and the date in the table above.
- US-007-AC5 (macOS, 1280x800): 1. Open the app, resize the host window to 1280x800 (or use a 1280x800 display scale). 2. On Home, look at the three logo tiles. 3. Pass if the Revamp, Relite and BTB logos are each fully visible inside their tile (no edge touches the tile border, nothing cut off) and readable from arm's length. Write Pass or Fail and the date in the table above.

### From session 7 (steps)

- US-025-AC8 (venue, projector): 1. Connect the event laptop to the venue projector as the second display and start the app; check the status reads "Display ready". 2. Open Quran, surah 67, text mode "Arabic + English", and press "Send to screen" without changing the zoom (scale 100). 3. Stand at the back row of the room. 4. Pass if the Arabic (with its marks) and the English of every verse on the page can be read without strain; step "Next" twice and check again. 5. Repeat with juz 30 page 1. Write Pass or Fail, the room, the projector and the date in the table above. Never marked passed by a session.

### From session 8 (steps)

- US-037-AC7 (macOS, then Windows): 1. Build and open the app (`docs/DEV-MAC.md` on macOS; the release installer on Windows) with an internet connection. 2. Press the Sunnah button in the rail and wait for the page. 3. If sunnah.com shows a "Just a moment..." check instead of its page, write Fail and note the host name shown in the address of any frame you can see (it may need adding to `sunnah.allowedHosts`, see NOTES.md session 8). 4. On the start page, search for "intention" and open the first result, then open one hadith. 5. On each of the three pages, Pass if only the search bar and the results or the hadith are visible: no site header menu, breadcrumb, side panel, donation or other banner, or footer. 6. For anything still visible that should be hidden, open Settings, find `sunnah.hideSelectors` in the config file (`~/Library/Application Support/sg.revamp.presenter/config.json` on macOS, `%APPDATA%\sg.revamp.presenter\config.json` on Windows), add a selector for it, reopen the Sunnah view and check again. 7. Record the final selector list and today's date in NOTES.md under "Decisions for Alfian" (the seeded list was written without seeing sunnah.com, marked unverified, 3 December 2026), and write Pass or Fail and the date in the table above. Never marked passed by a session.
- US-039-AC8 (macOS, then Windows; a second display or the big-window option for the audience): 1. Build and open the app (`docs/DEV-MAC.md` on macOS; the release installer on Windows) with the audience display ready. 2. Open Sunnah and search for any hadith, open it. 3. Press the Screenshot button in the rail. On the first time on macOS a system prompt asks for Screen Recording: grant it in System Settings, Privacy and Security, Screen Recording, then quit and reopen the app and repeat from step 2; note whether the reopen was needed. Without the permission the app must show "Could not capture the window. On Mac, allow Screen Recording for Revamp Presenter in System Settings. Code SHOT-CAPTURE." and send nothing. 4. Check the window turns dim with the hint "Drag to select · Esc to cancel" and that the hadith page is still visible under the dimming (frozen), not blank. 5. Drag a rectangle around the hadith text and release; press Present. 6. Pass if the audience display shows exactly that area, sharp (no blur, text as crisp as on the laptop, including on a Retina or 125 %/150 % scaled display) and not cut at any edge; and the Sunnah view is back and usable. 7. Press Screenshot again, select the same area, press Copy; paste into another app (Notes or TextEdit on macOS, Paint or Word on Windows). Pass if the pasted image is the same area, sharp. 8. Press Screenshot, then Esc: pass if nothing changes on the audience display and the Sunnah view is back. Write Pass or Fail, the display scale and the date in the table above. Never marked passed by a session.
- US-039-AC8 and US-039-AC7, capture refused (macOS): 1. In System Settings, Privacy and Security, Screen Recording, turn Revamp Presenter off (or run `tccutil reset ScreenCapture sg.revamp.presenter`), then quit and reopen the app with the audience display ready. 2. Open Sunnah and open any hadith; press the Screenshot button in the rail. 3. Open any slides page and press Screenshot. 4. Open the Quran view and press Screenshot. 5. In the Sunnah view press "Send to screen". Pass if every one of steps 2 to 5 shows "Could not capture the window. On Mac, allow Screen Recording for Revamp Presenter in System Settings. Code SHOT-CAPTURE.", draws no selection overlay, sends nothing (the audience display does not change) and puts nothing on the clipboard; and the Sunnah view is still shown and usable after steps 2 and 5. Write Pass or Fail, the OS and the date in the table above. Never marked passed by a session.

### From session 9 (steps)

- US-048-AC3 (macOS, a second display connected as an extended desktop): 1. Make the local build and open it (`docs/DEV-MAC.md`, "Make a local macOS build", steps 1 to 3). 2. Pass if the host window opens on Home with the three logo buttons and the status reads "Display ready". 3. Open REVAMP, READ, item 1 (or any slides page; with no internet, open it once online first so it is cached) and press "Send to screen". 4. Pass if the second display shows the first slide, fullscreen with no title bar, menu bar or dock, and Next in the control bar moves it to slide 2. 5. Press Stop. Write Pass or Fail, the macOS version and the date in the table above. Never marked passed by a session.
- US-044-AC4 (Windows 10 or 11, a standard user account): 1. On github.com, Releases, download `Revamp-Presenter_<version>_x64-setup.exe` from the newest release (or the workflow artefact of a manual run of build-windows). 2. Double-click it. If Windows shows "Windows protected your PC", click "More info", then "Run anyway". 3. Pass if no administrator password or "Do you want to allow this app to make changes" prompt appears and the installer finishes (it also installs WebView2 if the laptop lacks it). 4. Open the Start menu and type "Revamp". Pass if "Revamp Presenter" is listed and opens the app. Write Pass or Fail, the Windows version and the date in the table above. Never marked passed by a session.
- US-044-AC5 (Windows, first launch after a fresh install; no `%APPDATA%\sg.revamp.presenter` folder before): 1. Start Revamp Presenter from the Start menu. 2. Pass if the host window opens on Home with the three logo buttons. 3. Open Settings and check a few seeded values (for example About, "Check for updates when the app opens" is ticked). 4. Open the Quran view. Pass if it shows surah 1, verse 1 (1:1). Write Pass or Fail and the date in the table above. Never marked passed by a session.
- US-044-AC6 (each event laptop, before first use): 1. Press Windows+R, type `winver`, press Enter. 2. Write the laptop's name and the version and build shown (for example "Windows 11, version 24H2, OS build 26100.xxxx") into `docs/SETUP.md` under a heading "Event laptops". 3. Write Pass and the date in the table above once every laptop is listed. Never marked passed by a session.
- US-046-AC5 (Windows, before the first release; needs the updater key set up as in `docs/RELEASE.md`): 1. Set `"version"` in `package.json` to `0.0.1` on a branch, tag `v0.0.1`, let build-windows publish it, and install that installer on the test laptop. 2. In the app: choose a PDF in each slot, change a few settings (for example the idle screen and text zoom), open a few pages so they are cached, open the Quran at juz 5 and set a bookmark. Quit. 3. Bump to `0.0.2`, tag `v0.0.2`, let it publish (check `latest.json` is attached). 4. Start the app with the audience idle. Pass if the banner shows "Version 0.0.2 is available" with "Install and restart" and "Later". 5. Press "Install and restart". Pass if a progress line shows, the installer runs without questions and the app starts again by itself. 6. Pass if Settings, About shows "Version 0.0.2", and the settings, chosen PDFs, cached pages (try one offline), last juz (5) and bookmark are all as before. Also check `%APPDATA%\sg.revamp.presenter\config.json` and the cache folder still exist. Write Pass or Fail and the date in the table above. Never marked passed by a session.
- US-046-AC6 (Windows): 1. With version N installed and used (settings changed, PDFs chosen, bookmark set), download the installer of version N+1 from GitHub Releases. 2. Quit the app and run that installer by hand ("More info", "Run anyway" if SmartScreen asks). 3. Start the app. Pass if About shows N+1 and the settings, PDFs, cache, last juz and bookmark are unchanged. Write Pass or Fail and the date in the table above. Never marked passed by a session.
- US-047-AC3 (macOS with the local build, then Windows with the installed app): 1. Start Revamp Presenter and wait for the host window and the audience window (second display, or the big-window option). 2. Minimise the host window (or put another app in front of it). 3. Start the app again: macOS `open "src-tauri/target/release/bundle/macos/Revamp Presenter.app"` from Terminal (`open -n` forces a second copy, also try that); Windows the Start menu entry again. 4. Pass if the existing host window comes to the front, no second host or audience window appears, and the OS shows one copy of the app running (macOS Activity Monitor, search "Revamp"; Windows Task Manager, one "Revamp Presenter" with its WebView2 helpers). Write Pass or Fail, the OS and the date in the table above. Never marked passed by a session.
- US-047-AC5 (Windows): 1. With the app installed and used (change a setting, choose a PDF), quit it. 2. Open Settings, Apps, Installed apps, find "Revamp Presenter", choose Uninstall and confirm. 3. Pass if it disappears from Installed apps and from the Start menu. 4. Check `%APPDATA%\sg.revamp.presenter` still exists (settings are kept unless you delete them). 5. Install the same installer again and start the app. Pass if the changed setting and the PDF are still there. 6. Optionally delete `%APPDATA%\sg.revamp.presenter` and `%LOCALAPPDATA%\sg.revamp.presenter`, reinstall, and check the app starts with the seed settings. Write Pass or Fail and the date in the table above. Never marked passed by a session.
- US-043-AC5, audience window (installed app, a second display connected; macOS then Windows): 1. With the internet on, open Settings and press "Prepare for offline"; wait for the summary. 2. Turn the internet off (Wi-Fi off, cable out). 3. Open REVAMP, READ and a slides item (for example "Azan and doa after Azan"). Pass if the host shows the slides and "Saved copy from" with a date. 4. Press "Send to screen". Pass if the second display shows slide 1 within about half a second. 5. Press Next in the control bar until the last slide. Pass if every slide shows on the second display, none as a broken-image icon or the "could not be loaded" line. 6. Press Stop, turn the internet back on. Write Pass or Fail, the OS and the date in the table above. Never marked passed by a session.

### From session 13 (steps)

- US-007-AC5 and US-033-AC7, logos without the white box (macOS local build, then Windows; a second display for the audience): 1. Open the app on Home. Pass if the REVAMP and BTB logo buttons show no white rectangle on the cream tile (hover each one too: the tile colour changes and still no white rectangle), the logos are legible and not cropped, and the rail logo at the top left shows no white band inside its cream circle. 2. In Settings choose each idle screen in turn (REVAMP, RELITE, BTB). Pass if the second display shows that logo on the cream plate with no white rectangle and the colours as in the logo file. Write Pass or Fail, the OS and the date in the table above. Never marked passed by a session.
- Bigger live preview (no PRD criterion: Alfian's request, 4 December 2026; macOS then Windows, at the laptop's own resolution): 1. Open any slides page and press "Send to screen". 2. Pass if the preview at the top right is about twice its idle size, shows the same slide as the second display, and covers none of the control bar buttons, the status text or the breadcrumb. 3. Make the host window as small as it goes and check step 2 again. 4. Press Stop: the preview returns to its small idle size. Write Pass or Fail, the OS and the date. Never marked passed by a session.

### From session 14 (steps)

- Live preview panel (no PRD criterion: Alfian's request, 4 December 2026; macOS then Windows, installed app, a second display for the audience; supersedes the session 13 "Bigger live preview" steps): 1. Open any slides page and press "Send to screen". 2. Pass if a panel appears on the right of the content, below the top bar, with "Live" at its top, a "Hide preview" button and a preview that shows the same slide as the second display, and the slides view beside it still shows its slide, thumbnails and "Send to screen". 3. Press Black: the panel preview turns black with "Audience: black"; press Black again. 4. Press "Hide preview": the panel goes, the content takes the full width and the small preview returns at the top right with "Show preview"; the arrow keys still change the slide on the second display. 5. Press Stop, then "Send to screen" again: the panel stays hidden; press "Show preview" to bring it back. 6. Make the host window as small as it goes and repeat steps 2 to 4. Write Pass or Fail, the OS and the date. Never marked passed by a session.

### From session 16 (steps)

- Wheel scroll on a real trackpad and mouse (no PRD criterion: Alfian's request, 4 December 2026; Alfian, macOS local build, then Windows installed app; a second display for the audience): 1. Open READ item 9 ("Doa Sayyidul Istighfar 3x"), press A+ until 260%, press "Send to screen". 2. Put the pointer over the live preview in the side panel and scroll down slowly with two fingers on the trackpad. Pass if the text on the real audience window moves smoothly with the fingers, with no jump or stutter, and stops when the fingers stop. 3. Scroll quickly to the end and past it. Pass if the text stops at its end without bouncing back. 4. With a mouse, turn the wheel one notch at a time. Pass if each notch glides about a quarter of the audience screen and does not jump. 5. Press Black, scroll over the preview, press Black again. Pass if the text has moved. 6. Press "Keyboard: on" (it reads "Keyboard: off"), scroll over the preview. Pass if the audience text does not move. 7. Collapse the panel ("Hide preview") and scroll over the small top-bar preview. Pass if the audience text moves as in step 2. 8. Expand the panel again ("Show preview"). Scroll over the preview, then reverse direction at once, and also scroll far past the end and then back. Pass if the text turns back straight away each time.
- Text pages centred (no PRD criterion: Alfian's request, 4 December 2026; macOS then Windows): 1. Open READ item 9 and compare with https://www.revamp.sg/sayyidul-istighfar in a browser. Pass if the title, the Arabic, the transliteration and the translation are centred in the host text view as on the site. 2. Press "Send to screen". Pass if the audience screen shows the same blocks centred and the Arabic reads right to left.
- Wheel on the real audience window (no PRD criterion: Alfian's request, 4 December 2026, "Also audience screen"; US-001-AC3 amended; Alfian, macOS local build, then Windows installed app, with the audience window on a real second display): 1. Open READ item 9, press A+ until 260%, press "Send to screen". 2. Move the pointer onto the second display, over the audience window, and scroll down with the trackpad and then with a mouse wheel. Pass if the text on the audience window moves smoothly, the same way as when scrolling over the host's preview, and stops at the end. 3. Scroll up. Pass if it turns back at once. 4. Click and press arrow keys while the pointer is over the audience window. Pass if nothing changes on the audience screen and no button, cursor or scrollbar appears there. 5. Press "Keyboard: on" on the host (it reads "Keyboard: off") and scroll over the audience window. Pass if the text does not move. 6. Send a slides page and scroll over the audience window. Pass if the slide does not change.

### From session 17 (steps)

- Resources page with the site chrome hidden (no PRD criterion: Alfian's request, 4 December 2026; macOS local build, then Windows installed app, with internet): 1. Press "Resources" in the rail (below Sunnah). 2. Pass if the revamp.sg resources library appears inside the content area (its title, search box and categories) with no site header or menu, no mobile menu bar, no announcement bar, no cookie banner and no footer. The seeded selectors (`.Header`, `.Mobile`, `.Footer`, `.sqs-announcement-bar-dropzone`) were checked against the page's HTML fetched on 4 December 2026; `.sqs-cookie-banner-v2` (added by Squarespace's script) is unverified. 3. Open one resource from the library (for example a du'a) and check the same chrome stays hidden on that page. 4. Click a link that leaves revamp.sg (for example a social media icon, if any is visible). Pass if nothing happens and the page stays. 5. Press "Send to screen". Pass if the window dims with "Drag to select · Esc to cancel"; select an area and press Present; pass if the audience display shows that area. 6. For anything still visible that should be hidden, add a selector to `resourcesSite.hideSelectors` in the config file (paths as in the US-037-AC7 steps above), reopen Resources and check again; record the final list and the date in NOTES.md under "Decisions for Alfian". Write Pass or Fail, the OS and the date. Never marked passed by a session.
