/**
 * pdf.js and its bundled worker, loaded together on first use by `./pdfjs`. The worker is
 * imported as `?no-inline&url` so its URL module is not shared with session 1's contract page
 * (which imports `?url`); a shared chunk named `pdf.worker.min-*.js` would be caught by the
 * worker-removal check in `tests/contract/us-004-can-fail.spec.ts` and stop that page loading.
 */
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?no-inline&url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjs };
