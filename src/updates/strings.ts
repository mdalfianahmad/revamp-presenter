/** Labels of the update banner, the About card's update rows and the quit question (area J). */
export const UPDATE_STRINGS = {
  available: (version: string) => `Version ${version} is available`,
  install: "Install and restart",
  later: "Later",
  stopToUpdate: "Stop presenting to update",
  downloading: (percent: number | null) => (percent === null ? "Downloading the update" : `Downloading the update: ${percent}%`),
  installing: "Installing the update",
  latest: "You have the latest version",
  checkNow: "Check for updates",
  checking: "Checking",
  checkOnStart: "Check for updates when the app opens",
  version: (version: string) => `Version ${version}`,
  bannerLabel: "Update",
} as const;

export const QUIT_STRINGS = {
  question: "A presentation is live. Quit anyway?",
  quit: "Quit",
  cancel: "Cancel",
} as const;
