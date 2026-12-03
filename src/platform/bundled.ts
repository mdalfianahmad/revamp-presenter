/**
 * Session 7: files bundled with the app (the Quran data, copied into the web bundle by
 * `vite.config.ts`). They are same-origin static files, read as raw bytes so
 * the caller can prove nothing changed them (US-019-AC3). Nothing here can write.
 */

/** The bytes of a bundled file, by its path in the bundle. Rejects `BUNDLE-MISSING` when absent. */
export async function fetchBundled(path: string): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(new URL(path, document.baseURI).href);
  } catch {
    throw new Error("BUNDLE-MISSING: the bundled file could not be read");
  }
  if (!response.ok) throw new Error(`BUNDLE-MISSING: the bundled file answered ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** True only for an absolute https link with a host (the one kind `openExternal` opens). */
export function isHttpsLink(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return parsed.protocol === "https:" && parsed.hostname.length > 0 && url.startsWith("https://");
}
