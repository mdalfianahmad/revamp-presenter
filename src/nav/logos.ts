/** The programme logo files (`assets/logos/`, read-only) by programme. */
import revamp from "../../assets/logos/revamp.png";
import relite from "../../assets/logos/relite.png";
import btb from "../../assets/logos/btb.png";
import type { Programme } from "../config/schema";
import "./logo-blend.css";

/** Put on every programme logo <img> shown on a plate (see `logo-blend.ts`). */
export { LOGO_BLEND_CLASS } from "./logo-blend";

export const PROGRAMME_LOGOS: Record<Programme, string> = { revamp, relite, btb };

/** Order of the three Home buttons (US-007-AC1). */
export const PROGRAMME_ORDER: Programme[] = ["revamp", "relite", "btb"];
