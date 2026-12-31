# Adding qasidahs

There are three ways to add a qasidah. Pick by who needs it.

| Way | Who gets it | How |
|---|---|---|
| On the website (revamp.sg/qasaid) | Every laptop, at its next look | Add the page and link it from the list. Below, part 0. |
| In the app ("Add qasidah") | Only the laptop where you add it | One PDF is one qasidah. Below, part 1. |
| By software update (a new bundled master PDF) | Every laptop, after it installs the update | A new master PDF replaces the bundled one in a release. Below, part 2. |

## Part 0. Add a qasidah on the website

Make the qasidah's page on revamp.sg and link it from the list at revamp.sg/qasaid. The app shows it in the Qasidah view, tagged **Website**, the next time that view is opened with internet, or at once from Settings, **Website**, **Check the website now**. A page with slide images opens as slides, one without as text. It needs internet when shown, unless "Prepare for offline" was run after it was added. A Ramadan one linked from revamp.sg/ramadhan-qasaid also appears in Resources.

## Part 1. Add a qasidah in the app

1. Press **Qasidah** in the rail, then **Add qasidah** (next to the search field).
2. Choose the PDF. The whole PDF is the qasidah: it opens at page 1 and ends at its last page. A PDF holding several qasidahs is the release path (part 2), not this.
3. Type its name as you want it listed (required) and, if you like, its Arabic name. Both are shown exactly as typed.
4. Press **Add**. The PDF is copied into the app's own folder first; the qasidah is listed only once the copy is complete. A file that is not a PDF the app can open is refused (code `PDF-INVALID`) and nothing is added.

Added qasidahs come after the bundled ones, in the order you added them, tagged **Added**. Open and Send work as for the bundled ones. **Remove** (under the qasidah, asked once) deletes it from the list and deletes its copied PDF. Added qasidahs stay through app updates (they live in the app's data folder, like the slide PDFs).

## Part 2. Ship new qasidahs to every laptop (software update)

The app bundles one master PDF (`assets/qasidah/`). A new qasidah ships as a **new master PDF file with a new file name** that replaces the bundled one in a release. The old file is never edited; it is removed in the same release. (Why one file and not several side by side: see `NOTES.md`, session 20, "Decisions for Alfian".)

What the new master PDF needs (the current one already has all of this):

- index pages titled "Qasidahs (" within the first 12 pages, with a link on each qasidah's thumbnail to that qasidah's first page; the grid lists the qasidahs in that order;
- bookmarks (the PDF outline): one top-level bookmark per qasidah, at its first page; its title is the name shown in the grid;
- optionally the Arabic title as text on each qasidah's first page (shown above the name);
- if the new PDF gains a qasidah that is on revamp.sg/qasaid, its web address in `IN_BUNDLED_PDF` in `src/config/seed.ts`, so it is not listed twice;
- a qasidah with no index link can still be listed by its bookmark title: add the title to `OUTLINE_ADDITIONS` in `scripts/gen_qasidah_index.py` (today: "Prayer for Palestine").

Commands, from the repository folder, in Terminal (macOS) or Git Bash (Windows). Replace `NEW.pdf` with the new file's name (letters, digits, `.`, `-`, `_`; no spaces).

### Step 1. A branch and the new file

```sh
git checkout main && git pull && git checkout -b qasidah/new-master
cp ~/Downloads/NEW.pdf assets/qasidah/NEW.pdf
```

### Step 2. Point the app at the new file, and remove the old one

```sh
node scripts/switch-qasidah-pdf.mjs NEW.pdf
git rm assets/qasidah/OLD.pdf
```

The first command changes the file name in every file that names the bundled PDF and nothing else; it prints those files and the old name ("was ..."). It refuses, changing nothing, if `assets/qasidah/NEW.pdf` is missing, is not a PDF, or already is the bundled file. In the second, `OLD.pdf` is that old name (today `Mawlid_Recharge_Revamp_MASTER_updated_05.06.26.pdf`): it removes the old PDF from the repository.

### Step 3. Regenerate the qasidah list and the checksum

The generator needs `pypdf`. Install it in a virtual environment inside the repository folder (`.venv`, which git ignores), not into the system Python:

```sh
python3 -m venv .venv && . .venv/bin/activate && pip install pypdf==6.17.0
python3 -I scripts/gen_qasidah_index.py
(cd assets/qasidah && shasum -a 256 NEW.pdf > SHA256SUMS)
deactivate
```

On Windows, make and enter the environment with `py -m venv .venv` and then `.venv\Scripts\activate` (Command Prompt or PowerShell; in Git Bash, `. .venv/Scripts/activate`), then `pip install pypdf==6.17.0` and run the generator with `python -I scripts/gen_qasidah_index.py`. In Git Bash use `sha256sum NEW.pdf > SHA256SUMS` for the checksum line. Next time, only the activate command is needed (the environment stays). The generator prints how many qasidahs it found; it stops with a message if an `OUTLINE_ADDITIONS` title is not a bookmark in the new PDF (edit that list, then run it again).

### Step 4. Run the tests

Every suite, the same ones the checks on the pull request run:

```sh
npm ci
npm test
npm run build && npm run build:contract
npx playwright install chromium webkit
npx playwright test --reporter=dot
cargo test --manifest-path src-tauri/Cargo.toml --workspace
```

`npm test` is the unit and repository tests, `npx playwright test` the browser tests in Chromium and WebKit against the built app (`npm run build` first), and `cargo test --workspace` the Rust tests (it needs Rust, and on Linux the Tauri system libraries). If your laptop cannot run one of them, say so in the pull request: a Claude Code session runs the full gate (every suite above) before the pull request is merged, and the checks on the pull request run them too.

Some tests pin facts of the current master PDF, chosen when it was added, and fail for a new one until they are updated with the new PDF's facts in the same pull request. These are expected to fail: the byte size in `src-tauri/src/bundled_pdf.rs` (`9_254_678`) and in the "Bundled Qasidah PDF present" manual check; the 79 index-linked qasidahs and "Prayer for Palestine" last in `tests/unit/s17-qasidah.test.tsx` and `tests/repo/s17-qasidah-index.test.ts`; the qasidahs and pages named in `tests/unit/s17-qasidah.test.tsx`, `tests/browser/s17-qasidah.spec.ts` (page 169 of "Ahmad Ya Habibi") and the session 20 search tests (`alayka-bi-taqwallah`, `abki-ala-al-quds`, `ahmad-ya-habibi`). Updating them is a session's job: open a Claude Code session with this file and the failing test names. Every other test must pass.

### Step 5. Version, pull request, tag

Bump `"version"` in `package.json` as in `docs/RELEASE.md` ("Each release", step 1), then:

```sh
npm install --package-lock-only
git add -A && git commit -m "New qasidah master PDF" && git push -u origin qasidah/new-master
gh api repos/mdalfianahmad/revamp-presenter/pulls -f title="New qasidah master PDF" -f head=qasidah/new-master -f base=main
```

Merge the pull request once its checks are green, then press Release (`docs/RELEASE.md`, step 2). Laptops get the new qasidahs at their next update. The installer grows or shrinks by the difference in PDF size.
