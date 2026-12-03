import { Breadcrumb } from "../../nav/Breadcrumb";
import { useNav } from "../../nav/NavProvider";
import { NAV_STRINGS } from "../../nav/strings";
import { Icon } from "./icons";
import { SlotOutlet } from "./slots";

/** Back (hidden on Home), breadcrumb, and two empty slots for the live status and preview. */
export function TopBar() {
  const nav = useNav();
  return (
    <header className="topbar">
      {nav.state.stack.length > 1 && (
        <button type="button" className="topbar__back" aria-label={NAV_STRINGS.back} onClick={nav.back}>
          <Icon name="back" size={18} />
        </button>
      )}
      <Breadcrumb />
      <div className="topbar__spacer" />
      <div className="topbar__slot" data-slot="status"><SlotOutlet name="status" /></div>
      <div className="topbar__slot" data-slot="preview"><SlotOutlet name="preview" /></div>
    </header>
  );
}
