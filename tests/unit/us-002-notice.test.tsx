// @vitest-environment jsdom
// US-002-AC4 and AC6 on screen: the host shell, started on the in-memory bridge from a damaged
// config file or from one made by a newer version, shows the exact message to the user.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { renderShell, screen } from "./helpers/render-shell";

const fixture = (name: string) => readFileSync(`tests/fixtures/config/${name}`, "utf8");

/** The one visible alert in the shell, with its exact text. */
function shownNotice(): string | null {
  const alerts = screen.queryAllByRole("alert");
  expect(alerts.length, "one alert on screen").toBeLessThanOrEqual(1);
  return alerts.length === 1 ? alerts[0].textContent : null;
}

describe("US-002 config notices in the host shell", () => {
  test("US-002-AC4: started from a config.json that is not valid JSON, the host shell shows the CONFIG-CORRUPT message", async () => {
    const shell = await renderShell({ files: { "config.json": "{ this is not json" } });
    expect(shownNotice()).toBe("Settings file was damaged and has been reset. Code CONFIG-CORRUPT.");
    expect(shell.mem.files()["config.corrupt-1.json"]).toBe("{ this is not json");
    // The shell itself is up (Home), with the notice above it.
    expect(document.querySelector('[data-view="home"]')).not.toBeNull();
  });

  test("US-002-AC6: started from a config with a higher configVersion, the host shell shows the CONFIG-NEWER message and saves nothing", async () => {
    const newer = fixture("newer.json");
    const shell = await renderShell({ files: { "config.json": newer } });
    expect(shownNotice()).toBe("Settings were made by a newer version. Code CONFIG-NEWER.");
    expect(shell.mem.mutations).not.toContain("configSave");
    expect(shell.mem.files()["config.json"]).toBe(newer);
  });

  test("US-002-AC4: a valid config shows no notice (the alert is not always there)", async () => {
    await renderShell();
    expect(shownNotice()).toBeNull();
  });
});
