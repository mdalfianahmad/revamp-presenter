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

/** Audience text base size: audience height divided by this, times the zoom percent (US-033-AC2). */
export const AUDIENCE_TEXT_DIVISOR = 45;

/** Audience text column width as a share of the audience width (design/Audience.dc.html: 1080 of 1280). */
export const AUDIENCE_TEXT_COLUMN_SHARE = 1080 / 1280;

/** Reference audience size the host preview lays content out at (16:9, design/Audience.dc.html). */
export const AUDIENCE_REFERENCE = { width: 1280, height: 720 } as const;

/** Host preview box in the top bar (16:9, design/Main.dc.html). */
export const PREVIEW_SIZE = { width: 112, height: 63 } as const;

/**
 * Host preview while live or black (session 13, Alfian's request of 4 December 2026: "the live
 * preview can be bigger"). It fills the band the control bar (56 px plus its 1 px border,
 * controlbar.css) and the top bar (72 px, US-049-AC2) form at their right end: 117 + 2 border
 * px of the 128 px between the window top and the top bar's bottom border, 4 px from the top
 * and LIVE_PREVIEW_INSET_PX from the bottom. 16:9 like the audience reference. Idle keeps
 * PREVIEW_SIZE (design/Main.dc.html).
 */
export const LIVE_PREVIEW_SIZE = { width: 208, height: 117 } as const;

/** Gap between the live preview's bottom edge and the top bar's bottom border. */
export const LIVE_PREVIEW_INSET_PX = 5;

/** Border of the preview box on each side (preview.css). */
export const PREVIEW_BORDER_PX = 1;

/**
 * Room the control bar keeps free at its right end for the live preview, so it never covers a
 * control: the top bar's side padding (28 px, shell.css), the preview and its borders, a 12 px gap.
 */
export const LIVE_PREVIEW_RESERVE_PX = 28 + LIVE_PREVIEW_SIZE.width + 2 * PREVIEW_BORDER_PX + 12;

/** Smallest host window (US-049-AC4). */
export const HOST_MIN_WINDOW = { width: 1024, height: 600 } as const;

/** Widest line of text in a host text view (US-049-AC3). */
export const HOST_TEXT_MAX_LINE_PX = 780;

/** Smallest touch target of a control bar button (US-029-AC6). */
export const BAR_TARGET_MIN_PX = 44;
