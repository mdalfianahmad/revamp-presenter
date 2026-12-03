// Contract page for pdfjs-dist (legacy build): render page 1 of the fixture to a canvas.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

const status = document.getElementById("status")!;
const canvas = document.getElementById("pdf") as HTMLCanvasElement;

async function render() {
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ url: "/one-page.pdf" }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 1 });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
}

render().then(
  () => status.setAttribute("data-status", "rendered"),
  (err: unknown) => {
    status.setAttribute("data-status", "error");
    status.textContent = String(err);
  },
);
