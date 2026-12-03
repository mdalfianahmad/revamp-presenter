import { useState } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { userMessage } from "../../../log/errors";
import { useLogger } from "../../../log/react";

const ABOUT_STRINGS = { title: "About", openLog: "Open log folder" } as const;

/**
 * Settings card "About". Session 2 builds the "Open log folder" button only (US-003-AC5, which is
 * `[manual]`); the update controls and credits belong to later sessions.
 */
export function AboutCard() {
  const bridge = useHostBridge();
  const logger = useLogger();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="card" data-card="about">
      <h2>{ABOUT_STRINGS.title}</h2>
      <button
        type="button"
        className="button"
        onClick={() => {
          setProblem(null);
          bridge.openLogFolder().catch((e: unknown) => {
            logger.report("LOG-OPEN", { osError: e instanceof Error ? e.message : String(e) });
            setProblem(userMessage("LOG-OPEN"));
          });
        }}
      >
        {ABOUT_STRINGS.openLog}
      </button>
      {problem && (
        <span role="alert" className="field-error">
          {problem}
        </span>
      )}
    </div>
  );
}
