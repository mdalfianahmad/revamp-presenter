import { useState } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { detailFromError } from "../../../log/errors";
import { useLogger } from "../../../log/react";
import { ABOUT_STRINGS } from "./strings";
import { TanzilCredits } from "./Credits";
import { AboutUpdates } from "./AboutUpdates";

/**
 * Settings card "About". Session 2 builds "Open log folder" only; the update controls and
 * credits belong to later sessions. Opening the folder in the OS file manager is `[manual]`
 * (steps in docs/MANUAL-CHECKS.md); a failure is shown and logged like every other error
 * (US-003-AC2).
 */
export function AboutCard() {
  const bridge = useHostBridge();
  const logger = useLogger();
  const [problem, setProblem] = useState<string | null>(null);
  const openFolder = () => {
    setProblem(null);
    bridge.openLogFolder().catch((e: unknown) => {
      setProblem(logger.report("LOG-OPEN", detailFromError(e)));
    });
  };
  return (
    <div className="card" data-card="about">
      <h2>{ABOUT_STRINGS.title}</h2>
      <AboutUpdates />
      <button type="button" className="button" onClick={openFolder}>
        {ABOUT_STRINGS.openLog}
      </button>
      {problem && (
        <span role="alert" className="field-error">
          {problem}
        </span>
      )}
      <TanzilCredits />
    </div>
  );
}
