/**
 * Limits of the Tablet displays card (US-053, US-057): the one module that owns them. The port
 * and name rules are in `rules.ts`; the server's own limits are native (`presenter_core::remote`).
 */
export const TABLETS_CARD = {
  /**
   * How often the card asks for the remote status while it is shown, in ms. At most 2 s, so a
   * tablet joining or leaving is counted within 2 s even if its event is lost (US-053-AC2), and
   * well under the 5 s the address list must refresh in (US-053-AC3).
   */
  refreshMs: 2000,
} as const;

/** The drawn QR code (US-057-AC3). */
export const QR = {
  /** Light modules around the code, on every side (the standard quiet zone). */
  marginModules: 4,
  /** Smallest drawn width and height of the whole code, margin included, in CSS pixels. */
  minPx: 240,
  /** Error correction: M recovers about 15 % and keeps the code small for an address. */
  level: "M",
  dark: "#000000",
  light: "#ffffff",
} as const;

/**
 * The picture "Show on screen" sends (S29-qr, Alfian's request, 13 December 2026): the QR code of
 * the chosen address with the address under it, drawn into a PNG at the audience's 16:9 size and
 * presented as an `image` (the existing content kind; no new payload). Dark on white inside a white
 * square with the margin of `QR`, on the audience's black, the address in white below.
 */
export const QR_SCREEN = {
  width: 1920,
  height: 1080,
  background: "#000000",
  /** Largest side of the white square (code and margin), in pixels; modules are whole pixels. */
  codeMaxPx: 760,
  /** Space above the square. */
  top: 90,
  /** Space between the square and the address, and the address's height (its font size). */
  textGap: 50,
  textPx: 64,
  /** The address never runs wider than this; a long one is drawn smaller to fit. */
  textMaxWidth: 1760,
  textColour: "#ffffff",
  /** The app's own UI face (bundled), then any sans-serif. */
  fontFamily: '"DM Sans", sans-serif',
  fontWeight: 600,
  type: "image/png",
} as const;
