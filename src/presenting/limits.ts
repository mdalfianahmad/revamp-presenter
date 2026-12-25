/**
 * Every zoom and scroll limit and step, and the presenting layout numbers, defined once.
 * Sessions 5 (text view, slides) and 7 (Quran) import these. Never copy a number from here.
 */

/** Live text zoom, percent (US-029-AC4; config `text.defaultZoom` uses the same range). */
export const TEXT_ZOOM = { min: 100, max: 260, step: 20 } as const;

/** Live Quran scale, percent (US-029-AC4). */
export const QURAN_SCALE = { min: 60, max: 160, step: 10 } as const;

/** Text scroll position is a fraction of the scroll range (PRD Content kinds). */
export const SCROLL_FRACTION = { min: 0, max: 1 } as const;

/** Scroll steps in audience viewport heights: bar and Up/Down keys, Page Up/Page Down keys (US-029-AC4, US-030-AC1). */
export const SCROLL_STEP_VIEWPORTS = 0.25;
export const PAGE_STEP_VIEWPORTS = 0.9;

/**
 * Wheel and trackpad scrolling of live text (session 16; no PRD criterion: Alfian's request of
 * 4 December 2026). A wheel delta moves the live text in proportion: `pxPerViewport` wheel pixels
 * are one audience viewport height, so one 100 px mouse notch is one Down step
 * (SCROLL_STEP_VIEWPORTS); a line-mode delta counts `linePx` pixels a line, a page-mode delta one
 * Page Down (PAGE_STEP_VIEWPORTS). Deltas are summed per animation frame and the live text moves
 * at most `maxStepViewports` a frame, so a mouse notch glides over a few frames instead of
 * jumping, and still lands exactly where the wheel asked.
 */
export const WHEEL = { pxPerViewport: 400, linePx: 40, maxStepViewports: 0.1 } as const;

/** Audience text base size: audience height divided by this, times the zoom percent (US-033-AC2). */
export const AUDIENCE_TEXT_DIVISOR = 45;

/** Audience text column width as a share of the audience width (design/Audience.dc.html: 1080 of 1280). */
export const AUDIENCE_TEXT_COLUMN_SHARE = 1080 / 1280;

/** Reference audience size the host preview lays content out at (16:9, design/Audience.dc.html). */
export const AUDIENCE_REFERENCE = { width: 1280, height: 720 } as const;

/** Host preview box in the top bar (16:9, design/Main.dc.html). */
export const PREVIEW_SIZE = { width: 112, height: 63 } as const;

/** Border of the preview box on each side (preview.css). */
export const PREVIEW_BORDER_PX = 1;

/**
 * The live preview panel (session 14, Alfian's request of 4 December 2026: "let's try giving live
 * preview a larger panel"). While live or black the preview sits in its own panel docked on the
 * right of the content area, below the top bar. Its preview width (16:9, so every width is a
 * multiple of 16 and the height a whole number) steps down with the window width: the first step
 * whose `minWindowWidth` the window reaches. 448x252 at 1280 wide leaves the content view 709 px;
 * 256x144 at the host minimum (HOST_MIN_WINDOW, 1024x600) leaves it 645 px, the narrowest at
 * which the Quran view's controls fit in three rows and its verse list keeps about 140 px.
 */
export const LIVE_PANEL_PREVIEW_STEPS = [
  { minWindowWidth: 1920, width: 576 },
  { minWindowWidth: 1600, width: 512 },
  { minWindowWidth: 1280, width: 448 },
  { minWindowWidth: 1152, width: 384 },
  { minWindowWidth: 0, width: 256 },
] as const;

/** The panel's preview size for a host window width (16:9 like AUDIENCE_REFERENCE). */
export function livePanelPreviewSize(windowWidth: number): { width: number; height: number } {
  const step = LIVE_PANEL_PREVIEW_STEPS.find((s) => windowWidth >= s.minWindowWidth) ?? LIVE_PANEL_PREVIEW_STEPS[LIVE_PANEL_PREVIEW_STEPS.length - 1];
  return { width: step.width, height: (step.width * AUDIENCE_REFERENCE.height) / AUDIENCE_REFERENCE.width };
}

/** Inner padding of the live preview panel on each side, and its left rule. */
export const LIVE_PANEL_PADDING_PX = 14;
export const LIVE_PANEL_RULE_PX = 1;

/** The panel's outer width for a preview width: preview, its borders, padding and the rule. */
export function livePanelWidth(previewWidth: number): number {
  return previewWidth + 2 * PREVIEW_BORDER_PX + 2 * LIVE_PANEL_PADDING_PX + LIVE_PANEL_RULE_PX;
}

/**
 * The large live preview (session 34, US-032-AC2, AC5): the biggest box of the audience's shape, in
 * whole pixels, that fits a space (the caller takes the preview's border off first). Never smaller
 * than the top bar's preview, so a space not yet measured still draws.
 */
export function fitPreview(spaceWidth: number, spaceHeight: number): { width: number; height: number } {
  const stepW = AUDIENCE_REFERENCE.width / PREVIEW_ASPECT_STEPS;
  const stepH = AUDIENCE_REFERENCE.height / PREVIEW_ASPECT_STEPS;
  const steps = Math.max(PREVIEW_SIZE.width / stepW, Math.floor(Math.min(spaceWidth / stepW, spaceHeight / stepH)));
  return { width: steps * stepW, height: steps * stepH };
}

/** The reference size divides into this many 16x9 steps. */
const PREVIEW_ASPECT_STEPS = 80;

/** Smallest host window (US-049-AC4). */
export const HOST_MIN_WINDOW = { width: 1024, height: 600 } as const;

/** Widest line of text in a host text view (US-049-AC3). */
export const HOST_TEXT_MAX_LINE_PX = 780;

/** Smallest touch target of a control bar button (US-029-AC6). */
export const BAR_TARGET_MIN_PX = 44;
