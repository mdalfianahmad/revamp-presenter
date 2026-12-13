/**
 * "Show on screen" (S29-qr, Alfian's request, 13 December 2026): the QR code of an address with
 * the address written under it, drawn into a PNG data URL, so the Tablet displays card can present
 * it through the normal Send as an `image` (the content kind a screenshot uses). Drawn in the app
 * from the address alone (the module matrix of `qr.ts`), on a canvas: no request, no file.
 * Canvas calls: contract `tests/contract/s29-qr-screen.spec.ts`.
 */
import { QR, QR_SCREEN } from "./limits";
import { qrMatrix, qrSide, type QrMatrix } from "./qr";

export interface QrScreenLayout {
  /** Pixels per module, and the white square's side (code and margin) and place. */
  module: number;
  side: number;
  left: number;
  top: number;
  /** The band the address is drawn in. */
  textTop: number;
  textBottom: number;
}

export function qrScreenLayout(m: QrMatrix): QrScreenLayout {
  const modules = qrSide(m);
  const module = Math.max(1, Math.floor(QR_SCREEN.codeMaxPx / modules));
  const side = module * modules;
  const top = QR_SCREEN.top;
  const textTop = top + side + QR_SCREEN.textGap;
  return { module, side, left: Math.floor((QR_SCREEN.width - side) / 2), top, textTop, textBottom: textTop + QR_SCREEN.textPx * 1.4 };
}

/** Draw the code of `m` and `address` on `canvas`; the PNG as a `data:image/png` URL. */
export function drawQrScreen(canvas: HTMLCanvasElement, m: QrMatrix, address: string): string {
  canvas.width = QR_SCREEN.width;
  canvas.height = QR_SCREEN.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas");
  const at = qrScreenLayout(m);
  ctx.fillStyle = QR_SCREEN.background;
  ctx.fillRect(0, 0, QR_SCREEN.width, QR_SCREEN.height);
  ctx.fillStyle = QR.light;
  ctx.fillRect(at.left, at.top, at.side, at.side);
  ctx.fillStyle = QR.dark;
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (m.dark(r, c)) ctx.fillRect(at.left + (c + QR.marginModules) * at.module, at.top + (r + QR.marginModules) * at.module, at.module, at.module);
    }
  }
  let px: number = QR_SCREEN.textPx;
  const font = (size: number) => `${QR_SCREEN.fontWeight} ${size}px ${QR_SCREEN.fontFamily}`;
  ctx.font = font(px);
  const width = ctx.measureText(address).width;
  if (width > QR_SCREEN.textMaxWidth) {
    px = Math.floor((px * QR_SCREEN.textMaxWidth) / width);
    ctx.font = font(px);
  }
  ctx.fillStyle = QR_SCREEN.textColour;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(address, QR_SCREEN.width / 2, at.textTop);
  return canvas.toDataURL(QR_SCREEN.type);
}

/** The PNG of the QR code of `address` with the address under it (a new canvas each time). */
export function qrScreenPng(address: string): string {
  return drawQrScreen(document.createElement("canvas"), qrMatrix(address), address);
}
