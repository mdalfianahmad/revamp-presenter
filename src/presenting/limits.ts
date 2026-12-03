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

/** Smallest host window (US-049-AC4). */
export const HOST_MIN_WINDOW = { width: 1024, height: 600 } as const;

/** Widest line of text in a host text view (US-049-AC3). */
export const HOST_TEXT_MAX_LINE_PX = 780;

/** Smallest touch target of a control bar button (US-029-AC6). */
export const BAR_TARGET_MIN_PX = 44;
