/**
 * The QR code of one address (US-057): drawn here as an SVG from the address string alone, dark
 * on white with a margin of `QR.marginModules` modules, at least `QR.minPx` CSS pixels wide. No
 * image file, no request, no service.
 */
import { useMemo } from "react";
import { QR } from "./limits";
import { qrMatrix, qrPath, qrSide } from "./qr";
import { TABLETS_CARD_STRINGS as S } from "./strings";
import { fillMessage } from "../../../slides/strings";

export function QrCode({ text }: { text: string }) {
  const { side, d } = useMemo(() => {
    const m = qrMatrix(text);
    return { side: qrSide(m), d: qrPath(m) };
  }, [text]);
  return (
    <svg
      data-qr={text}
      role="img"
      aria-label={fillMessage(S.qrLabel, { address: text })}
      viewBox={`0 0 ${side} ${side}`}
      width={QR.minPx}
      height={QR.minPx}
      shapeRendering="crispEdges"
      className="tablets-card__qr"
    >
      <rect width={side} height={side} fill={QR.light} />
      <path d={d} fill={QR.dark} />
    </svg>
  );
}
