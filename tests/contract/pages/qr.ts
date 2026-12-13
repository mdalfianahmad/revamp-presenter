// Contract page for `qrcode-generator` through the app's QR module (src/settings/cards/tablets/qr.ts):
// the code of `?text=` is drawn as an SVG exactly as the card draws it (dark on white, the margin,
// the smallest size). `&wipe=1` clears the three finder patterns, so the test can be shown failing.
import { qrMatrix, qrPath, qrSide, type QrMatrix } from "../../../src/settings/cards/tablets/qr";
import { QR } from "../../../src/settings/cards/tablets/limits";

const SVG = "http://www.w3.org/2000/svg";
const params = new URLSearchParams(location.search);
const status = document.getElementById("status")!;
try {
  const real = qrMatrix(params.get("text") ?? "");
  const finder = (r: number, c: number) => (r < 8 && c < 8) || (r < 8 && c >= real.size - 8) || (r >= real.size - 8 && c < 8);
  const m: QrMatrix = params.get("wipe") ? { size: real.size, dark: (r, c) => !finder(r, c) && real.dark(r, c) } : real;
  const side = qrSide(m);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${side} ${side}`);
  svg.setAttribute("width", String(QR.minPx));
  svg.setAttribute("height", String(QR.minPx));
  svg.setAttribute("shape-rendering", "crispEdges");
  const bg = document.createElementNS(SVG, "rect");
  bg.setAttribute("width", String(side));
  bg.setAttribute("height", String(side));
  bg.setAttribute("fill", QR.light);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", qrPath(m));
  path.setAttribute("fill", QR.dark);
  svg.append(bg, path);
  document.getElementById("qr")!.append(svg);
  status.setAttribute("data-status", "drawn");
} catch (e) {
  status.setAttribute("data-status", "error");
  status.textContent = String(e);
}
