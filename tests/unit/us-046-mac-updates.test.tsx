// @vitest-environment jsdom
// Session 31 (Alfian, 14 December 2026: "get the remote update done for both windows and mac").
// The banner installs on macOS as on Windows (US-046-AC7, amended), and a feed with no entry for
// this platform's updater key is "no update" on both platforms: no banner, no error, no
// UPDATE-CHECK line (the Tauri updater itself would fail with TargetNotFound). Running version
// and feeds are fixtures (US-045-AC9).
import { fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { userMessage } from "../../src/log/errors";
import { checkForUpdate } from "../../src/updates/check";
import { judgeFeed } from "../../src/updates/feed";
import { UPDATE_STRINGS } from "../../src/updates/strings";
import { liveState, view } from "./helpers/presenting";
import { banner, bannerButton, feedFile, renderUpdatesShell, RUNNING, settle } from "./helpers/updates-shell";
import { openTabId } from "./helpers/tabs";

const MAC = "darwin-aarch64";
const WINDOWS = "windows-x86_64";

/** Fixture feed 1.4.1 with exactly these platform entries (Windows' entry is the fixture's own). */
function feedWith(platforms: string[]): string {
  const base = JSON.parse(feedFile("1.4.1")) as { platforms: Record<string, { url: string; signature: string }> };
  const mac = { signature: "bWFjIGZpeHR1cmUK", url: "https://github.com/mdalfianahmad/revamp-presenter/releases/download/v1.4.1/Revamp-Presenter_1.4.1_aarch64.app.tar.gz" };
  const entries: Record<string, { url: string; signature: string }> = {};
  for (const p of platforms) entries[p] = p === WINDOWS ? base.platforms[WINDOWS] : mac;
  return JSON.stringify({ ...base, platforms: entries }, null, 2);
}

const BOTH = feedWith([WINDOWS, MAC]);
const installButton = () => bannerButton(UPDATE_STRINGS.install) as HTMLButtonElement | null;
const updateLines = (lines: string[]) => lines.filter((l) => l.includes("UPDATE-"));
const openAbout = async () => {
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  openTabId("about");
  await waitFor(() => expect(document.querySelector('[data-card="about"]')).not.toBeNull());
  return document.querySelector<HTMLElement>('[data-card="about"]')!;
};

describe("US-046-AC7 the feed is read for this platform's updater key", () => {
  test("US-046-AC7: a feed with no entry for this platform is no update, on macOS and on Windows", () => {
    expect(judgeFeed(feedWith([WINDOWS]), RUNNING, MAC)).toEqual({ kind: "latest" });
    expect(judgeFeed(feedWith([MAC]), RUNNING, WINDOWS)).toEqual({ kind: "latest" });
    expect(judgeFeed(feedWith([]), RUNNING, MAC)).toEqual({ kind: "latest" });
    // An installer-specific key alone ("darwin-aarch64-app") is not the key our feeds write.
    expect(judgeFeed(feedWith([`${MAC}-app`]), RUNNING, MAC)).toEqual({ kind: "latest" });
    // A platform the updater knows no key for (null) never gets an update.
    expect(judgeFeed(BOTH, RUNNING, null)).toEqual({ kind: "latest" });
  });

  test("US-046-AC7: with its entry present, each platform sees the newer version; equal, lower and malformed feeds stay as before", () => {
    for (const target of [MAC, WINDOWS]) {
      expect(judgeFeed(BOTH, RUNNING, target), target).toEqual({ kind: "available", version: "1.4.1" });
      expect(judgeFeed(feedWith([target]), RUNNING, target), target).toEqual({ kind: "available", version: "1.4.1" });
      expect(judgeFeed(feedWith([target]), "1.4.1", target), target).toEqual({ kind: "latest" });
      expect(judgeFeed(feedFile("malformed"), RUNNING, target), target).toEqual({ kind: "malformed" });
      // A broken entry for the other platform still makes the whole file malformed.
      const broken = JSON.stringify({ ...JSON.parse(feedWith([target])), platforms: { ...JSON.parse(feedWith([target])).platforms, other: { url: 1 } } });
      expect(judgeFeed(broken, RUNNING, target), target).toEqual({ kind: "malformed" });
    }
  });

  test("US-046-AC7: the check passes this platform's key to the feed judgement", async () => {
    const wait = () => new Promise<void>(() => undefined);
    expect(await checkForUpdate({ feed: async () => feedWith([WINDOWS]), running: RUNNING, target: MAC, wait })).toEqual({ kind: "latest" });
    expect(await checkForUpdate({ feed: async () => feedWith([MAC]), running: RUNNING, target: MAC, wait })).toEqual({ kind: "available", version: "1.4.1" });
  });
});

describe("US-046-AC7 no entry for this platform in the shipped shell", () => {
  for (const [platform, target, other] of [["macOS", MAC, WINDOWS], ["Windows", WINDOWS, MAC]] as const) {
    test(`US-046-AC7: ${platform}: a feed listing only the other platform shows no banner, no error and writes no UPDATE-CHECK line`, async () => {
      const r = await renderUpdatesShell({ update: { target, feed: { text: feedWith([other]) } } });
      await waitFor(() => expect(r.mem.updateFeedRequests()).toBe(1));
      await settle(10);
      expect(banner()).toBeNull();
      expect(document.querySelector("[role=alert]")).toBeNull();
      expect(updateLines(r.mem.logLines())).toEqual([]);
      // "Check for updates" reports it as the latest version, not as a failure.
      const about = await openAbout();
      fireEvent.click(Array.from(about.querySelectorAll("button")).find((b) => b.textContent === UPDATE_STRINGS.checkNow)!);
      await waitFor(() => expect(about.querySelector("[data-update-result]")?.textContent).toBe(UPDATE_STRINGS.latest));
      expect(updateLines(r.mem.logLines())).toEqual([]);
      expect(banner()).toBeNull();
      expect(r.mem.updateInstalls()).toEqual([]);
    });

    test(`US-046-AC7: ${platform}: once the release lists this platform too, the next start shows the banner with Install and restart`, async () => {
      const r = await renderUpdatesShell({ update: { target, feed: { text: BOTH } } });
      await waitFor(() => expect(banner()).not.toBeNull());
      expect(banner()!.textContent).toContain("Version 1.4.1 is available");
      expect(installButton()).not.toBeNull();
      fireEvent.click(installButton()!);
      await waitFor(() => expect(r.mem.updateInstalls()).toEqual(["1.4.1"]));
    });
  }
});

describe("US-046-AC7 on macOS the banner installs with the same rules as Windows (AC1 to AC3)", () => {
  const mac = { target: MAC, feed: { text: BOTH } };

  test("US-046-AC7: macOS: while live or black, Install and restart is disabled with 'Stop presenting to update' (AC1)", async () => {
    for (const audience of ["live", "black"] as const) {
      const r = await renderUpdatesShell({ seed: view(liveState("slides", audience)), update: mac });
      await waitFor(() => expect(banner()).not.toBeNull());
      expect(installButton()!.disabled, audience).toBe(true);
      expect(banner()!.querySelector("[data-update-hint]")?.textContent).toBe("Stop presenting to update");
      fireEvent.click(installButton()!);
      await settle();
      expect(r.mem.updateInstalls(), audience).toEqual([]);
      r.unmount();
    }
    const idle = await renderUpdatesShell({ update: mac });
    await waitFor(() => expect(banner()).not.toBeNull());
    expect(installButton()!.disabled).toBe(false);
    expect(banner()!.querySelector("[data-update-hint]")).toBeNull();
    fireEvent.click(installButton()!);
    await waitFor(() => expect(idle.mem.updateInstalls()).toEqual(["1.4.1"]));
  });

  test("US-046-AC7: macOS: the download shows progress, and a failed download shows UPDATE-DOWNLOAD and leaves the app working (AC2)", async () => {
    const r = await renderUpdatesShell({ update: { ...mac, install: { chunks: [30, 30], total: 120, hold: true, error: "UPDATE-DOWNLOAD: connection reset" } } });
    await waitFor(() => expect(banner()).not.toBeNull());
    fireEvent.click(installButton()!);
    await waitFor(() => expect(banner()!.querySelector("[data-update-progress]")?.textContent).toBe("Downloading the update: 50%"));
    expect(installButton()!.disabled).toBe(true);
    r.mem.releaseInstall();
    await waitFor(() => expect(banner()!.querySelector("[data-update-error]")?.textContent).toBe(userMessage("UPDATE-DOWNLOAD")));
    expect(r.mem.updateInstalls()).toEqual([]);
    expect(installButton()!.disabled).toBe(false);
  });

  test("US-046-AC7: macOS: an update whose signature does not verify is not installed and shows UPDATE-SIGNATURE (AC3)", async () => {
    const r = await renderUpdatesShell({ update: { ...mac, install: { chunks: [100], total: 100, error: "UPDATE-SIGNATURE: the signature does not match" } } });
    await waitFor(() => expect(banner()).not.toBeNull());
    fireEvent.click(installButton()!);
    await waitFor(() => expect(banner()!.querySelector("[data-update-error]")?.textContent).toBe(userMessage("UPDATE-SIGNATURE")));
    expect(r.mem.updateInstalls()).toEqual([]);
  });
});
