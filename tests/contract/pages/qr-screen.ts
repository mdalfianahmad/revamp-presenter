// Contract page (session 29) for the "Show on screen" PNG through the app's own module
// (src/settings/cards/tablets/qrImage.ts): the PNG of `?text=` as a data URL and where its parts
// are, on #status. `&wipe=1` clears the three finder patterns, so the test can be shown failing.
import { drawQrScreen, qrScreenLayout } from "../../../src/settings/cards/tablets/qrImage";
import { qrMatrix, type QrMatrix } from "../../../src/settings/cards/tablets/qr";

const params = new URLSearchParams(location.search);
const status = document.getElementById("status")!;
try {
  const text = params.get("text") ?? "";
  const real = qrMatrix(text);
  const finder = (r: number, c: number) => (r < 8 && c < 8) || (r < 8 && c >= real.size - 8) || (r >= real.size - 8 && c < 8);
  const m: QrMatrix = params.get("wipe") ? { size: real.size, dark: (r, c) => !finder(r, c) && real.dark(r, c) } : real;
  const canvas = document.createElement("canvas");
  const url = drawQrScreen(canvas, m, text);
  const layout = qrScreenLayout(m);
  status.setAttribute("data-png", url);
  status.setAttribute("data-layout", JSON.stringify({ codeBottom: layout.top + layout.side, textTop: layout.textTop, textBottom: layout.textBottom }));
  status.setAttribute("data-status", "drawn");
} catch (e) {
  status.setAttribute("data-status", "error");
  status.textContent = String(e);
}
