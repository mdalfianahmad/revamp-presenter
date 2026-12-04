# Running and building on a Mac

This is the macOS part of the setup guide (`docs/SETUP.md`). It closes US-048-AC1: how to run Revamp Presenter in development mode on your Mac, and how to make a local macOS build you can open like any app. One command per step. Type each command in Terminal (Applications, Utilities, Terminal), press Return, and compare what you see with "Expected output".

The macOS build is for testing only. It is not signed and not shared with anyone (PRD 8.6). The Windows installer comes from GitHub Actions (`docs/RELEASE.md`).

## Before the first run

You do these once per Mac. They take about 15 minutes, mostly downloads.

### Step 1. Install Apple's command line tools

```sh
xcode-select --install
```

What it does: installs the compiler and tools that Rust needs to build a Mac app.

Expected output: a window asks "Install the command line developer tools?". Click Install and wait until it says the software was installed. If they are already there, Terminal prints `xcode-select: note: Command line tools are already installed` (that is fine).

### Step 2. Install Rust

```sh
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

What it does: installs Rust (the language of the app's native part) with `rustup`, its installer.

Expected output: a menu ending in `>`. Press Return to choose "Proceed with standard installation". It ends with `Rust is installed now. Great!`. Then quit Terminal (Cmd+Q) and open it again so the new commands are found.

### Step 3. Check Rust

```sh
rustc --version
```

What it does: prints the Rust version.

Expected output: one line like `rustc 1.97.0 (...)`. The number must be 1.90 or higher. If it is lower, run `rustup update` and check again.

### Step 4. Install Node.js 22

```sh
brew install node@22
```

What it does: installs Node.js 22, which builds the app's screens. This uses Homebrew (https://brew.sh); if `brew` is not found, install Homebrew first with the one command on that page, or download the Node.js 22 macOS installer from https://nodejs.org instead.

Expected output: Homebrew downloads and ends with a summary for `node@22`. If it says `node@22 is keg-only`, also run the one `echo ... >> ~/.zshrc` line it prints, then quit and reopen Terminal.

### Step 5. Check Node.js

```sh
node --version
```

What it does: prints the Node.js version.

Expected output: one line starting with `v22.` (for example `v22.23.0`).

### Step 6. Go to the project folder

```sh
cd ~/revamp-presenter
```

What it does: moves Terminal into your copy of the repository. Use the folder where you cloned it if it is somewhere else (for example `cd ~/Documents/revamp-presenter`).

Expected output: nothing is printed. The prompt now ends with `revamp-presenter %`.

## Run in development mode

Use this while testing changes: the app opens from the source, and edits to the screens show after a reload. Run the steps in the project folder (Step 6 above).

### Step 1. Install the project's packages

```sh
npm ci
```

What it does: installs the exact package versions listed in `package-lock.json` into `node_modules/`.

Expected output: a few lines ending with `added NNN packages ... in NNs`. Warnings that start with `npm warn` are fine; a line starting with `npm error` is not.

### Step 2. Start the app in development mode

```sh
npm run tauri dev
```

What it does: starts the screen server (Vite) and builds and opens the app. The first time it compiles the native part, which takes 3 to 6 minutes; later starts take seconds.

Expected output: `VITE ... ready in ... ms` and `Local: http://localhost:1420/`, then many `Compiling ...` lines, then `Running target/debug/revamp-presenter`. Two windows open: "Revamp Presenter" showing Home with the three logo buttons, and "Revamp Presenter Audience". To stop, click Terminal and press Ctrl+C.

## Make a local macOS build

Use this to test the app the way it will run: a real `.app` that does not need Terminal. Run the steps in the project folder.

### Step 1. Install the project's packages

```sh
npm ci
```

What it does: installs the exact package versions (skip it if you just ran it above).

Expected output: ends with `added NNN packages ... in NNs`.

### Step 2. Build the app and a disk image

```sh
npm run tauri build -- --bundles app,dmg
```

What it does: builds the screens for production, compiles the native part in release mode and packs it as `Revamp Presenter.app` and a `.dmg` disk image. It takes 5 to 10 minutes the first time. The app is not signed (that is expected for a test build).

Expected output: ends with `Finished 2 bundles at:` followed by two paths, one ending in `bundle/macos/Revamp Presenter.app` and one ending in `bundle/dmg/Revamp Presenter_<version>_aarch64.dmg` (`x64` instead of `aarch64` on an Intel Mac). `<version>` is the version in `package.json`.

### Step 3. Open the build

```sh
open "src-tauri/target/release/bundle/macos/Revamp Presenter.app"
```

What it does: opens the app you just built, as if you double-clicked it in Finder.

Expected output: nothing is printed in Terminal. The "Revamp Presenter" window opens on Home, and the audience window opens (on the second display when one is connected). If macOS says the app "cannot be opened because the developer cannot be verified", open it once with right-click (or Control-click) on the app in Finder, then Open, then Open again.

### Step 4. Check the version

```sh
defaults read "$PWD/src-tauri/target/release/bundle/macos/Revamp Presenter.app/Contents/Info" CFBundleShortVersionString
```

What it does: reads the version the build carries.

Expected output: the version in `package.json` (for example `0.1.0`). Settings, About in the app shows the same number.

## Next

- The manual checks that use this build are in `docs/MANUAL-CHECKS.md` (for example US-048-AC3: open the build, Home, send the fixture slides to a second display).
- If a step fails, copy the last 20 lines Terminal printed into a note for the next fix session.
