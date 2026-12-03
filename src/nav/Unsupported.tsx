import { useEffect } from "react";
import { userMessage } from "../log/errors";
import { useLogger } from "../log/react";

/** The disabled item shown for a node whose type is unknown (US-008-AC5). */
export function useUnsupportedReport(nodeId: string) {
  const logger = useLogger();
  useEffect(() => {
    logger.report("NAV-TYPE", { kind: "unknown-type", node: nodeId });
  }, [logger, nodeId]);
}

export const unsupportedMessage = () => userMessage("NAV-TYPE");
