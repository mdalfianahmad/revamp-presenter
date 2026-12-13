/**
 * The QR code of an address (US-057), made in the app from the address string alone: no network
 * request, no image file, no service. `qrcode-generator` gives the module matrix; this module
 * turns it into one SVG path, which the card draws dark on white with the margin of `QR`.
 */
import qrcode from "qrcode-generator";
import { QR } from "./limits";

export interface QrMatrix {
  /** Modules per side (without the margin). */
  size: number;
  dark(row: number, col: number): boolean;
}

/** The QR modules of `text` (byte mode, smallest version that holds it). */
export function qrMatrix(text: string): QrMatrix {
  const code = qrcode(0, QR.level);
  code.addData(text, "Byte");
  code.make();
  const size = code.getModuleCount();
  return { size, dark: (row, col) => code.isDark(row, col) };
}

/** Modules per side including the margin on both sides. */
export function qrSide(m: QrMatrix): number {
  return m.size + 2 * QR.marginModules;
}

/** One SVG path of every dark module, one unit per module, offset by the margin. */
export function qrPath(m: QrMatrix): string {
  const parts: string[] = [];
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (m.dark(r, c)) parts.push(`M${c + QR.marginModules} ${r + QR.marginModules}h1v1h-1z`);
    }
  }
  return parts.join("");
}
