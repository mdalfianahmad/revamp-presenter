/**
 * Tablet page entry (remote.html), served to tablets by the tablet server (PRD area K).
 *
 * Session 26: a minimal shell only, a black page that loads, so the server's page route and the
 * bundle files it serves are tested (US-050-AC3). Session 27 builds the page.
 */

/** The page's background until session 27 draws the audience view. */
const SHELL_BACKGROUND = "#000";

const root = document.documentElement;
root.style.background = SHELL_BACKGROUND;
// Read by the browser tests to know the page's script ran.
root.dataset.remoteShell = "ready";
