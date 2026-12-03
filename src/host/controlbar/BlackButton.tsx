/**
 * The one Black control (US-031-AC3): the rail and the control bar render this same component,
 * so both always show the same state (`aria-pressed`) and do the same thing.
 */
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";

export interface BlackButtonProps {
  className: string;
  children?: React.ReactNode;
  /** The rail's `data-rail` id when it is the rail's button. */
  railId?: string;
}

export function BlackButton({ className, children, railId }: BlackButtonProps) {
  const p = usePresenting();
  const on = p.state.audience === "black";
  return (
    <button
      type="button"
      className={className}
      data-black-control
      data-rail={railId}
      aria-pressed={on}
      disabled={p.state.audience === "idle"}
      onClick={p.black}
    >
      {children}
      {PRESENTING_STRINGS.bar.black}
    </button>
  );
}
