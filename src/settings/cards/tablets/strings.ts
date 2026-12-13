/**
 * Wording of the "Tablet displays" settings card (US-053, US-056, US-057): the one module that
 * owns these labels. Error sentences come from the catalogue (`src/log/errors.ts`) through
 * `userMessage`, so the card and the log say the same thing.
 */
import { REMOTE_RULES } from "./rules";

export const TABLETS_CARD_STRINGS = {
  title: "Tablet displays",
  /** The switch (US-053-AC1). */
  enabled: "Show the audience screen on tablets",
  port: "Port",
  /** Shown under the port field for an entry that is not accepted (US-053-AC4). */
  portInvalid: `Use a number from ${REMOTE_RULES.portMin} to ${REMOTE_RULES.portMax}`,
  name: "Name",
  /** Shown under the name field for an entry that is not accepted (US-056-AC3). */
  nameInvalid: "Use lowercase letters, numbers and hyphens",
  /** Heading of the address list. */
  addresses: "Address to open on a tablet",
  /** Beside the name address (US-056-AC4). */
  saveThisOne: "Save this one on the tablets",
  /** The address the QR code shows now (US-057-AC2). */
  shownInCode: "In the code",
  /** How many tablets are connected (US-053-AC2); `{n}` is the number. */
  connected: { one: "1 tablet connected", other: "{n} tablets connected" },
  /** Under the QR code. */
  qrCaption: "Point the tablet's camera here",
  qrLabel: "QR code of {address}",
  /** Beside the QR code: presents it, with its address, on the audience screen and the tablets (S29-qr). */
  showOnScreen: "Show on screen",
  /** The title of that live content in the host's live panel. */
  shownTitle: "Address for the tablets",
  /** While tablet displays are off. */
  off: "Off. Turn it on to see the address for the tablets.",
  /** While the switch is on and the server has not answered yet. */
  starting: "Starting…",
} as const;
