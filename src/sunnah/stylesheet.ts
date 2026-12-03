/**
 * The stylesheet that hides parts of sunnah.com in the Sunnah surface (US-037-AC2), built from
 * config `sunnah.hideSelectors` only: no selector is written in code. One rule per selector, and
 * the page script inserts each rule on its own, so a selector the engine cannot parse drops only
 * its own rule, and a list with no match hides nothing (US-037-AC6).
 *
 * The native side evaluates `buildInjectScript(...)` in the surface before the page's scripts
 * and again after each page load (`src-tauri/src/sunnah.rs`).
 */

/** The id of the one `<style>` element the script keeps in the page. */
export const HIDE_STYLE_ID = "revamp-presenter-hide";

/**
 * A selector that could end its rule early (a brace) or open a comment is left out; so is a
 * blank entry. Everything else is used exactly as written.
 */
function usable(selector: string): boolean {
  return /\S/.test(selector) && !/[{}]/.test(selector) && !selector.includes("/*");
}

/** One `display: none` rule per usable selector, in order. */
export function buildHideRules(selectors: readonly string[]): string[] {
  return selectors.filter(usable).map((s) => `${s} { display: none !important; }`);
}

/** The stylesheet as text: the rules of `buildHideRules`, one per line. Empty for an empty list. */
export function buildHideStylesheet(selectors: readonly string[]): string {
  return buildHideRules(selectors)
    .map((rule) => `${rule}\n`)
    .join("");
}

/**
 * A self-contained script that makes the page's one hide `<style>` element hold exactly the rules
 * for `selectors` (creating it once, replacing its rules on later runs). Each rule is inserted on
 * its own and a rule the engine refuses is skipped. It waits for the document element when it
 * runs before the page has one. It reads nothing from the page and calls nothing in the app.
 */
export function buildInjectScript(selectors: readonly string[]): string {
  return `(() => {
  const rules = ${JSON.stringify(buildHideRules(selectors))};
  const id = ${JSON.stringify(HIDE_STYLE_ID)};
  const put = () => {
    let style = document.getElementById(id);
    if (!style) {
      style = document.createElement("style");
      style.id = id;
      (document.head || document.documentElement).appendChild(style);
    }
    const sheet = style.sheet;
    if (!sheet) return;
    while (sheet.cssRules.length > 0) sheet.deleteRule(0);
    for (const rule of rules) {
      try {
        sheet.insertRule(rule, sheet.cssRules.length);
      } catch (e) {
        // A selector this engine cannot parse hides nothing; the others still apply.
      }
    }
  };
  if (document.documentElement) put();
  else document.addEventListener("DOMContentLoaded", put, { once: true });
})();`;
}
