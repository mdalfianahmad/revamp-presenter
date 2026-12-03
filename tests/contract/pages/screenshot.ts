// Contract page for the screenshot crop (US-039-AC3): the app's own crop math and canvas cut,
// bundled as the app bundles them, exposed to the spec.
import { cropRect } from "../../../src/screenshot/crop";
import { cropPng, frozenUrl, releaseUrl } from "../../../src/screenshot/image";

(window as unknown as { __shot: unknown }).__shot = { cropRect, cropPng, frozenUrl, releaseUrl };
document.getElementById("status")!.setAttribute("data-status", "ready");
