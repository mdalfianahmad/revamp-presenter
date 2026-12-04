/**
 * The live control bar (UI-D3, US-029) at the top of the host window, shown exactly while the
 * audience is live or black, on every host screen. Nine buttons, each with an accessible name
 * and a 44 px target; the ones that do not apply to the live kind are disabled.
 */
import { KIND_CONTROLS } from "../../presenting/applies";
import { LIVE_PREVIEW_RESERVE_PX, SCROLL_STEP_VIEWPORTS } from "../../presenting/limits";
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import { BlackButton } from "./BlackButton";
import { BarIcon } from "./icons";
import "./controlbar.css";

const S = PRESENTING_STRINGS.bar;

function IconButton({ name, label, disabled, onClick }: { name: Parameters<typeof BarIcon>[0]["name"]; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" className="control-bar__button" aria-label={label} disabled={disabled} onClick={onClick}>
      <BarIcon name={name} />
    </button>
  );
}

export function ControlBar() {
  const p = usePresenting();
  const { audience, live, keyboard } = p.state;
  if (audience === "idle" || !live) return null;
  const applies = KIND_CONTROLS[live.kind];
  return (
    <section className="control-bar" data-control-bar aria-label={S.label} style={{ paddingRight: `${LIVE_PREVIEW_RESERVE_PX}px` }}>
      <span className="control-bar__live">{S.liveTitle}</span>
      <span className="control-bar__title" data-control-bar-title>
        {live.title}
      </span>
      <div className="control-bar__buttons">
        <IconButton name="previous" label={S.previous} disabled={!applies.paged} onClick={() => p.page(-1)} />
        <IconButton name="next" label={S.next} disabled={!applies.paged} onClick={() => p.page(1)} />
        <IconButton name="scrollUp" label={S.scrollUp} disabled={!applies.scrolls} onClick={() => p.scroll(-SCROLL_STEP_VIEWPORTS)} />
        <IconButton name="scrollDown" label={S.scrollDown} disabled={!applies.scrolls} onClick={() => p.scroll(SCROLL_STEP_VIEWPORTS)} />
        <IconButton name="zoomOut" label={S.zoomOut} disabled={!applies.zooms} onClick={() => p.zoom(-1)} />
        <IconButton name="zoomIn" label={S.zoomIn} disabled={!applies.zooms} onClick={() => p.zoom(1)} />
        <BlackButton className="control-bar__button control-bar__button--text" />
        <button type="button" className="control-bar__button control-bar__button--text control-bar__button--stop" onClick={p.stop}>
          {S.stop}
        </button>
        <button
          type="button"
          className="control-bar__button control-bar__button--text"
          data-keyboard-toggle
          aria-pressed={keyboard === "on"}
          onClick={p.toggleKeyboard}
        >
          {keyboard === "on" ? PRESENTING_STRINGS.keyboard.on : PRESENTING_STRINGS.keyboard.off}
        </button>
      </div>
    </section>
  );
}
