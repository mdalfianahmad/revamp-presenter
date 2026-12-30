/**
 * Route registry for the host window. Extension point created by session 1.
 *
 * APPEND CONVENTION (every later session):
 * - Add one entry per screen to `routes`, below the marker line. Never reorder, rename or
 *   remove another session's entry.
 * - `id` is stable and unique. The route outlet renders the component inside an element
 *   carrying `data-route="<id>"`; tests select screens by that attribute.
 * - The route with id `HOME_ROUTE_ID` is what the host window shows on start (US-001-AC1).
 *   Session 2 registers the real Home here; until then the host shell shows a placeholder.
 * - Labels shown to the user come from config or from the module that owns them, never a
 *   literal in a component (CLAUDE.md).
 */
import type { ComponentType } from "react";
import { HostShell } from "./shell/HostShell";
import { PageView } from "../pages/PageView";
import { PdfView } from "../pdf/PdfView";
import { QuranView } from "../quran/QuranView";
import { SunnahView } from "../sunnah/SunnahView";
import { ResourcesView } from "../nav/ResourcesView";
import { QasidahView } from "../qasidah/QasidahView";
import { MawlidView } from "../nav/MawlidView";
import { PdfsView } from "../pdf/PdfsView";

export const HOME_ROUTE_ID = "home";

export interface RouteDef {
  /** Stable id, also the `data-route` attribute value. */
  id: string;
  component: ComponentType;
}

export const routes: RouteDef[] = [
  // ---- append routes below this line ----
  // Session 2: the host shell (rail, top bar, outlet). Content views register as `view:<name>`.
  { id: HOME_ROUTE_ID, component: HostShell },
  // Session 5: resource pages (slides or text) and PDF slides.
  { id: "view:page", component: PageView },
  { id: "view:pdf", component: PdfView },
  // Session 7: the Quran view (whole surah, juz, pick verses).
  { id: "view:quran", component: QuranView },
  // Session 8: the embedded sunnah.com view.
  { id: "view:sunnah", component: SunnahView },
  // Session 17: the Resources view and the Qasidah grid. Session 19: Resources is the native list
  // (`src/nav/ResourcesView.tsx`), no longer the embedded revamp.sg page.
  { id: "view:resources", component: ResourcesView },
  { id: "view:qasidah", component: QasidahView },
  // US-058 and US-059: the Mawlid menu and the PDFs page.
  { id: "view:mawlid", component: MawlidView },
  { id: "view:pdfs", component: PdfsView },
];

export function findRoute(id: string): RouteDef | undefined {
  return routes.find((r) => r.id === id);
}
