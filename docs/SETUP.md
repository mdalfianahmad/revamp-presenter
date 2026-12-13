# Setup guide

Read by: Alfian. Once, before the build starts. About 20 minutes.

Every step says what it does and what you should see. Do them in order. If what you see differs, stop at that step.

You need: your GitHub account (`mdalfianahmad`), and a Claude plan that includes cloud sessions (Pro, Max or Team).

You do not need yet: Rust, Node or Xcode on your Mac, a Windows laptop, or any key. Those come at the build point (Part B).

## Part A: before the build

### Step 1. Check the repo is there

What it does: confirms the prep files are on GitHub.

1. Open https://github.com/mdalfianahmad/revamp-presenter
2. You should see a file list including `PRD.md`, `CLAUDE.md`, `SESSIONS.md`, and folders `data`, `assets`, `design`, `docs`, `prompts`, `scripts`.
3. Near the repo name it should say **Public**.

### Step 2. Let Claude reach the repo

What it does: allows cloud sessions to copy the repo and push their work to it.

1. Open https://claude.ai/code
2. If it asks you to connect GitHub, follow the prompts and approve the Claude GitHub App.
3. When GitHub asks which repositories, choose either "All repositories" or "Only select repositories" and tick `revamp-presenter`.
4. Back on claude.ai/code, click the repository selector on the new-session box. You should see `mdalfianahmad/revamp-presenter` in the list.

If it is not in the list: on GitHub go to your profile picture, **Settings**, **Applications**, find **Claude**, **Configure**, and add `revamp-presenter` under Repository access.

### Step 3. Create the cloud environment

What it does: tells the cloud computer which websites it may reach and which tools to install before a session starts. Without this, the browser tests cannot run and session 1 cannot look at revamp.sg.

1. On https://claude.ai/code, open the environment selector on the new-session box (it shows **Default**).
2. Select **New environment** at the bottom of the menu.
3. Name it `revamp-presenter`.
4. Select the **Network access** row. Choose **Limited**. Keep **Allow package managers** ticked.
5. In **Allowed domains**, paste these, one per line:

```text
www.revamp.sg
revamp.sg
images.squarespace-cdn.com
static1.squarespace.com
sunnah.com
*.sunnah.com
cdn.playwright.dev
playwright.download.prss.microsoft.com
archive.ubuntu.com
security.ubuntu.com
tauri.app
v2.tauri.app
```

6. Select the **Setup script** row. Open the file `scripts/cloud-setup.sh` in the repo on GitHub, copy all of it, and paste it into the box.
7. Leave **Environment variables** empty. Never put a password or key there: anyone using the environment can read it.
8. Select **Add environment**.

You should see `revamp-presenter` as the selected environment.

Why those domains: the first four and `sunnah.com` let session 1 inspect the real pages. The Playwright and Ubuntu ones let the setup script install the two test browsers and the Linux libraries the app needs to compile. The Tauri ones let sessions read the current framework documentation.

### Step 4. Know what "build point" means

Nothing to click. From the moment you start the run until the build point, sessions ask you nothing. They decide small forks themselves and write each one in `NOTES.md` under "Decisions for Alfian". They stop only for things they are forbidden to decide. The run ends in one of two files at the top of the repo:

- `BUILD-POINT.md`: everything is merged and a Windows installer was built. Your turn (Part B).
- `STOPPED.md`: the run hit something it must not decide. The file names the one decision it needs.

### Step 5. Start the run

What it does: starts one cloud session that runs all 9 build sessions in order, has each one reviewed by a separate pass, merges each, and stops at the build point.

1. On https://claude.ai/code, start a new session.
2. Repository: `mdalfianahmad/revamp-presenter`. Environment: `revamp-presenter`.
3. Model: **Opus** (the top model in the list).
4. Mode dropdown: choose the mode that works without stopping for approval (shown as **Auto**, where your plan offers it). This is your setting to choose. If you leave it on a mode that asks, the run will pause and wait for you each time it needs an approval.
5. Open `prompts/RUN-ALL.md` in the repo. Copy everything inside the grey code block. Paste it as the first message. Send.

You should see the session read a few files, then report that it is starting session 1.

You can close the browser. The session keeps running. Check back at https://claude.ai/code whenever you like. Do not type into it unless it has written `STOPPED.md`: a message mid-run interrupts it.

If the session ends early (a usage limit, a timeout): start a new session the same way and paste the same prompt. It reads `LEDGER.md` and continues from the first session that is not merged.

## Part B: at the build point

`BUILD-POINT.md` lists these in order with links. In short:

1. **Run it on your Mac.** `docs/DEV-MAC.md` (written by session 9) gives the installs and commands, one at a time, with expected output. This is where Rust, Node and the Xcode command line tools get installed.
2. **Manual checks on the Mac.** Work through `docs/MANUAL-CHECKS.md` with a second display connected. Write Pass or Fail beside each. The first screenshot will show a macOS Screen Recording prompt: allow it.
3. **Find a Windows laptop.** On it, press the Windows key, type `winver`, press Enter. Write the version here:

| Laptop | Windows version (from winver) | Date checked |
|---|---|---|
| | | |

4. **Install on Windows.** Download the installer from the GitHub Actions run linked in `BUILD-POINT.md`. Windows shows a blue "Windows protected your PC" box because the installer is unsigned. Click **More info**, then **Run anyway**. Then do the Windows rows of `docs/MANUAL-CHECKS.md`.
5. **Give me the results in one batch.** Everything that failed becomes one punch list, grouped into two or three fix sessions (`docs/LANDING.md`).
6. **Before the first real release:** create the updater key, following `docs/RELEASE.md`. Until you do, the app runs normally but cannot update itself.
7. **Tablet displays:** volunteers set up the tablets at a venue with `docs/TABLETS.md`.

## Things that take longest: start them early

- Access to a Windows laptop for an hour. Nothing else in Part B has a wait.
