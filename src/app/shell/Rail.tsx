import { LOGO_BLEND_CLASS, PROGRAMME_LOGOS } from "../../nav/logos";
import { useNav } from "../../nav/NavProvider";
import { NAV_STRINGS } from "../../nav/strings";
import { Icon } from "./icons";
import { SlotOutlet, type SlotName } from "./slots";

function RailButton({ id, onClick, disabled }: { id: keyof typeof NAV_STRINGS.rail; onClick?: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="rail__button" data-rail={id} onClick={onClick} disabled={disabled}>
      <Icon name={id} />
      {NAV_STRINGS.rail[id]}
    </button>
  );
}

/** Present, Black and Screenshot are wired by later sessions through `registerSlot`. */
function SlotButton({ id, slot }: { id: "present" | "black" | "screenshot"; slot: SlotName }) {
  return <SlotOutlet name={slot} fallback={<RailButton id={id} disabled />} />;
}

/** The rail, top to bottom: logo, Home, Present, Black, Screenshot, Quran, Sunnah, Settings (US-010-AC3). */
export function Rail() {
  const nav = useNav();
  return (
    <nav aria-label={NAV_STRINGS.railLabel} className="rail">
      <div className="rail__logo" data-rail="logo">
        <img className={LOGO_BLEND_CLASS} src={PROGRAMME_LOGOS.revamp} alt="" draggable={false} />
      </div>
      <RailButton id="home" onClick={nav.goHome} />
      <hr className="rail__rule" />
      <SlotButton id="present" slot="railPresent" />
      <SlotButton id="black" slot="railBlack" />
      <SlotButton id="screenshot" slot="railScreenshot" />
      <hr className="rail__rule" />
      <RailButton id="quran" onClick={() => nav.openRail("quran")} />
      <RailButton id="sunnah" onClick={() => nav.openRail("sunnah")} />
      <div className="rail__spacer" />
      <RailButton id="settings" onClick={() => nav.openRail("settings")} />
    </nav>
  );
}
