/**
 * Where the Sunnah surface may go (US-037-AC4): an http or https URL whose host is one of
 * config `sunnah.allowedHosts` or a subdomain of one. Case does not matter. The same rule is
 * applied natively to every navigation of the surface (`allowed_url` in
 * `src-tauri/src/sunnah.rs`); this copy serves the view and the in-memory bridge.
 */
export function isAllowedUrl(url: string, allowedHosts: readonly string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  const host = parsed.hostname.toLowerCase();
  return allowedHosts.some((allowed) => {
    const a = allowed.toLowerCase();
    return a.length > 0 && (host === a || host.endsWith(`.${a}`));
  });
}

/**
 * A navigation the surface may make: an allowed URL, or an empty frame (`about:blank`,
 * `about:srcdoc`), which cannot leave the page. Same rule as `allowed_navigation` in
 * `src-tauri/src/sunnah.rs`.
 */
export function isAllowedNavigation(url: string, allowedHosts: readonly string[]): boolean {
  return url === "about:blank" || url === "about:srcdoc" || isAllowedUrl(url, allowedHosts);
}
