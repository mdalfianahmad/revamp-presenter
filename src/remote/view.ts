/**
 * The check a tablet makes of a view from the stream before it is drawn.
 *
 * The audience window's own check (`parseAudienceView`, `src/presenting/validate.ts`) is used as it
 * is. It accepts an image or a cached slide only as a `data:image/` URL, and the server has
 * replaced every such URL by `/asset/<id>` (PRD "Shared contracts"). So the images named by an
 * `/asset/` path are checked on a stand-in data URL of the same place, by the same validator, and
 * the real paths are put back. Nothing else is changed: strings, Arabic and translation text
 * included, are the strings received (PRD "Text rule").
 */
import type { IdleScreen } from "../config/schema";
import type { AudienceView } from "../presenting/types";
import { parseAudienceView } from "../presenting/validate";

/** An image of the latest published state: `/asset/` and the 64 lowercase hex digits of its SHA-256. */
const ASSET_PATH = /^\/asset\/[0-9a-f]{64}$/;
const STAND_IN_PNG = "data:image/png;tablet-asset";
const STAND_IN_IMAGE = "data:image/tablet-asset";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isAsset = (v: unknown): v is string => typeof v === "string" && ASSET_PATH.test(v);

export function parseTabletView(value: unknown, fallbackIdle: IdleScreen): AudienceView | null {
  if (!isObj(value) || !isObj(value.live) || !isObj(value.live.payload)) return parseAudienceView(value, fallbackIdle);
  const { live } = value;
  const payload = live.payload as Obj;
  let probe: Obj | null = null;
  if (live.kind === "image" && isAsset(payload.png)) probe = { ...payload, png: STAND_IN_PNG };
  if (live.kind === "slides" && Array.isArray(payload.sources) && payload.sources.some(isAsset)) {
    probe = { ...payload, sources: payload.sources.map((s) => (isAsset(s) ? STAND_IN_IMAGE : s)) };
  }
  if (!probe) return parseAudienceView(value, fallbackIdle);
  const parsed = parseAudienceView({ ...value, live: { ...live, payload: probe } }, fallbackIdle);
  if (!parsed || !parsed.live) return null;
  return { ...parsed, live: { ...parsed.live, payload } as unknown as AudienceView["live"] };
}
