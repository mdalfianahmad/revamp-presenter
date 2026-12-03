import { Breadcrumb } from "../../nav/Breadcrumb";
import { useNav } from "../../nav/NavProvider";
import { NAV_STRINGS } from "../../nav/strings";
import { Icon } from "./icons";
import { getSlot } from "./slots";

/** Back (hidden on Home), breadcrumb, and two empty slots for the live status and preview. */
export function TopBar() {
  const nav = useNav();
  const Status = getSlot("status");
  const Preview = getSlot("preview");
  return (
    <header className="topbar">
      {nav.state.stack.length > 1 && (
        <button type="button" className="topbar__back" aria-label={NAV_STRINGS.back} onClick={nav.back}>
          <Icon name="back" size={18} />
        </button>
      )}
      <Breadcrumb />
      <div className="topbar__spacer" />
      <div className="topbar__slot" data-slot="status">{Status ? <Status /> : null}</div>
      <div className="topbar__slot" data-slot="preview">{Preview ? <Preview /> : null}</div>
    </header>
  );
}
