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
