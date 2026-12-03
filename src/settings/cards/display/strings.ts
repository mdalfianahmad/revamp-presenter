/** Wording of the "Display" settings card. Programme names for the idle screen come from config. */
import { TEXT_ZOOM } from "../../../presenting/limits";

export const DISPLAY_CARD_STRINGS = {
  title: "Display",
  presentTo: "Present to",
  auto: "Auto",
  notConnected: "not connected",
  fallback: "No second display: open big window instead",
  idleScreen: "Idle screen",
  idleNone: "None",
  textSize: "Default page text size",
  /** Shown under the text size field for an input that is not accepted (US-040-AC5). */
  textSizeInvalid: `Use ${TEXT_ZOOM.min} to ${TEXT_ZOOM.max} in steps of ${TEXT_ZOOM.step}`,
  /** Between a monitor's name and its size, and between width and height. */
  sizeTimes: "×",
} as const;
