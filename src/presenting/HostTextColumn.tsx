/**
 * The column a host text view sets its text in (US-049-AC3): it grows with the window up to
 * `HOST_TEXT_MAX_LINE_PX`, so no line is wider than that on a large screen. The text view
 * (session 5) wraps its content in this.
 */
import type { ReactNode } from "react";
import { HOST_TEXT_MAX_LINE_PX } from "./limits";

export function HostTextColumn({ children }: { children?: ReactNode }) {
  return (
    <div className="host-text-column" data-host-text-column style={{ width: "100%", maxWidth: `${HOST_TEXT_MAX_LINE_PX}px`, boxSizing: "border-box" }}>
      {children}
    </div>
  );
}
