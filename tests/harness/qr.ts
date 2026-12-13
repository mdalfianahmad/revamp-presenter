/**
 * Session 28: read a QR code back from drawn pixels (US-057). `jsqr` is a dev dependency used by
 * tests only; the app never decodes. Node only.
 */
import jsQR from "jsqr";
import { decodePng } from "./png";

/** The text of the QR code in a PNG screenshot, or null when none can be read. */
export function decodeQrPng(png: Buffer): string | null {
  const img = decodePng(png);
  return decodeQrPixels(img.width, img.height, (x, y) => img.pixel(x, y));
}

/** The text of the QR code in an image given pixel by pixel, or null when none can be read. */
export function decodeQrPixels(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): string | null {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const found = jsQR(data, width, height, { inversionAttempts: "dontInvert" });
  return found ? found.data : null;
}
