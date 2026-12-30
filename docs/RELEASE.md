# Releasing Revamp Presenter

How a new version reaches the laptops: you bump one number and press Release on GitHub. It tags the version, builds and signs the Windows installer, publishes a GitHub Release, then adds the Mac app and its signed update. Installed apps see the new version at their next start (Settings, About, "Check for updates" also works).

Everything below is done by Alfian. Sessions never create the key, a tag or a release.

New qasidahs for every laptop ship in a release too: put the new master PDF in place first, as in `docs/QASIDAH.md` (part 2), then release as below.

## What the pieces are

- **The version.** It lives in one place: `"version"` in `package.json`. `src-tauri/tauri.conf.json` says `"version": "../package.json"`, so the installer name, the About card and the update feed all read that one number (US-044-AC2). Format: `MAJOR.MINOR.PATCH`, numbers only (for example `1.4.0`). Versions compare part by part as numbers, so `0.10.0` is newer than `0.9.0`.
- **The installer.** `Revamp-Presenter_<version>_x64-setup.exe`. It installs for the current user (no administrator password) and carries the WebView2 bootstrapper, so it works on a PC without WebView2.
- **The Mac update archive.** `Revamp-Presenter_<version>_aarch64.app.tar.gz` and its `.sig`, made by the macOS workflow when the key secret exists. The Mac app installs it in place (since 14 December 2026, US-046-AC7).
- **The update feed.** `latest.json`, attached to each release. It has one entry per platform: `windows-x86_64` (written by the Windows release) and `darwin-aarch64` (added by the macOS workflow). An app whose platform has no entry sees no update and no error, so Macs see the new version only after that. The app reads it from `https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json` (set in `src-tauri/tauri.conf.json`, `plugins.updater.endpoints`). GitHub always points that link at the newest release.
- **The updater key pair.** A private key signs each installer; the public key inside the app checks the signature before installing. An update whose signature does not match is refused (US-046-AC3).

## One-time setup: the updater key

You do this once. Keep the private key and its password in your password manager. If you lose them, installed apps can no longer update themselves and every laptop must install the next version by hand.

### Step 1. Make the key pair

```sh
npx tauri signer generate -w ~/.tauri/revamp-presenter.key
```

What it does: creates the private key file `~/.tauri/revamp-presenter.key` and the public key `~/.tauri/revamp-presenter.key.pub`. It asks for a password; choose a long one.

Expected output: it prints the public key and says where both files are. Never paste the private key or the password into a chat, an issue, a commit or a file in this repository.

### Step 2. Put the public key in the app

Open `~/.tauri/revamp-presenter.key.pub` in a text editor and copy its whole content (one line). In `src-tauri/tauri.conf.json`, replace the placeholder `CONTENT FROM PUBLICKEY.PEM` under `plugins.updater.pubkey` with it. Commit and push that change (a pull request is fine; the public key is not a secret).

Until this is done the app works normally but reports "Could not check." for updates (error code UPDATE-CHECK): updates are not configured.

### Step 3. Add the two secrets to GitHub

In the repository on github.com: Settings, Secrets and variables, Actions, New repository secret. Add:

| Name | Value |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | the whole content of `~/.tauri/revamp-presenter.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | the password from Step 1 |

The Windows and macOS workflows read them only as environment variables of their signed build step. If they are missing, the builds still succeed and make the installer and the disk image, but without an update signature or Mac update archive, and the release has no `latest.json` (installed apps then see no update; the macOS run says in its log that there is no feed to add the Mac update to).

## Each release

### Step 1. Bump the version

Edit `"version"` in `package.json` (for example from `1.4.0` to `1.4.1`). Change nothing else: every other place reads this number. Run `npm install --package-lock-only` so `package-lock.json` carries the same number, then merge the change to `main` through a pull request.

### Step 2. Press Release

On github.com: Actions, "Release" (left list), "Run workflow", leave the branch on `main`, "Run workflow". On a phone's browser it works too.

What it does: waits for the tests on `main` to be green, tags the version, builds Windows, then the Mac, and checks that the update feed offers the version to both. About 30 minutes. Installed apps then see the update.

Expected output: the run is green and its summary says "v1.4.1 is released for Windows and Mac". If it is red, its summary says what stopped it. Press Release again once that is fixed: it does only what is missing.

- "already released": the version was not raised (Step 1).
- "no signed Windows update" or "no signed Mac update": the updater key secrets are missing (One-time setup, Step 3).

Then do the manual checks in `docs/MANUAL-CHECKS.md` (US-044-AC4 to AC6, US-046-AC5, AC6 and AC8) on real laptops.

## By hand, if the button is unavailable

### 1. Tag the version on main

```sh
git checkout main && git pull && git tag v1.4.1 && git push origin v1.4.1
```

What it does: marks the commit and starts `.github/workflows/build-windows.yml`. The tag must be `v` plus exactly the version in `package.json`; the release job checks this and stops if they differ.

Expected output: `* [new tag] v1.4.1 -> v1.4.1`. On github.com, Actions, "build-windows" starts. The `installer` job takes about 15 to 25 minutes, then `release` publishes the GitHub Release with the installer, its `.sig` and `latest.json`.

### 2. Check the release

On github.com, Releases, the new release lists `Revamp-Presenter_1.4.1_x64-setup.exe`, `Revamp-Presenter_1.4.1_x64-setup.exe.sig` and `latest.json`. The manual checks in `docs/MANUAL-CHECKS.md` (US-044-AC4 to AC6, US-046-AC5 and AC6) are done on a real Windows PC with this release.

A manual run (Actions, build-windows, Run workflow) builds and uploads the installer as a workflow artefact but publishes no release.

### 3. Attach the Mac app and its update (required for Mac updates)

Do this after 2, once the release exists. Without it, Macs see no update for this version (no error either).

On github.com: Actions, "build-macos", Run workflow. Leave "Use workflow from" on `main`. In the tag box type the release tag (for example `v1.4.1`). Run workflow.

What it does: builds the Mac app from that tag (about 10 to 15 minutes). With the key secrets set (One-time setup, Step 3) it also signs the Mac update archive. It attaches `Revamp-Presenter_<version>_aarch64.dmg`, `Revamp-Presenter_<version>_aarch64.app.tar.gz` and its `.sig` to that release, then downloads the release's `latest.json`, adds the `darwin-aarch64` entry (the Windows entry stays exactly as it was) and puts it back. Running it again replaces the files and the Mac entry.

Expected output: both jobs green; the release lists the `.dmg`, the `.app.tar.gz` and its `.sig`, and `latest.json` now names both `windows-x86_64` and `darwin-aarch64`. If the log of "Add the Mac update to the release's update feed" says "The release has no latest.json" or "No signed update archive", the key secrets are missing (the Windows or the Mac build had none): Macs then do not see this update.

Limits: Apple Silicon Macs only. The app is ad-hoc signed and not notarized, so the first open of a downloaded `.dmg` needs System Settings, Privacy & Security, Open Anyway. Macs on 0.4.0 or older have no install button: they must install the next `.dmg` by hand once; after that they update in the app ("Install and restart" in the banner). With the tag box empty, the run only builds and publishes nothing.

## Installer options (confirmed against Tauri 2.13)

Checked against the configuration schema shipped with `@tauri-apps/cli` 2.13.0 (`node_modules/@tauri-apps/cli/config.schema.json`) and the Tauri 2 guide "Windows Installer" (v2.tauri.app/distribute/windows-installer):

| Setting in `src-tauri/tauri.conf.json` | Value | Effect |
|---|---|---|
| `bundle.windows.nsis.installMode` | `"currentUser"` | Installs under the user's profile, no administrator access (PRD 8.6). |
| `bundle.windows.webviewInstallMode` | `{ "type": "embedBootstrapper", "silent": true }` | The installer carries the WebView2 bootstrapper and installs WebView2 when it is missing. |
| `bundle.createUpdaterArtifacts` | `false` | Off for local builds; the workflow turns it on with `--config '{"bundle":{"createUpdaterArtifacts":true}}'` only when the key secret exists (spike f). |
| `plugins.updater.pubkey` | the public key (Step 2) | Checks update signatures. |
| `plugins.updater.endpoints` | the `latest.json` link above | Where the app looks for updates. |
| `plugins.updater.windows.installMode` | `"passive"` | The installer shows a progress bar and needs no clicks. |

The workflow builds with `npx tauri build --bundles nsis` and then renames Tauri's `Revamp Presenter_<version>_x64-setup.exe` to `Revamp-Presenter_<version>_x64-setup.exe` with `src/updates/release-cli.ts`.
