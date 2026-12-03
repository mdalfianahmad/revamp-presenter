// Contract page for `dompurify` through the app's one sanitiser (src/pages/sanitize.ts): the
// hostile fixture page is sanitised and inserted into this live document, where a surviving
// script, handler, iframe or javascript: link would run and set the sentinel.
import hostile from "../../fixtures/pages/hostile.format-json.json";
import { sanitizePageHtml } from "../../../src/pages/sanitize";

const status = document.getElementById("status")!;
const out = document.getElementById("out")!;
try {
  out.innerHTML = sanitizePageHtml((hostile as { mainContent: string }).mainContent, []);
  status.setAttribute("data-status", "sanitised");
} catch (e) {
  status.setAttribute("data-status", "error");
  status.textContent = String(e);
}
