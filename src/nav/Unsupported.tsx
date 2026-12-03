import { useEffect } from "react";
import { userMessage } from "../log/errors";
import { useLogger } from "../log/react";

/** The disabled item shown for a node whose type is unknown (US-008-AC5). */
export function useUnsupportedReport(nodeId: string, type: string) {
  const logger = useLogger();
  useEffect(() => {
    logger.report("NAV-TYPE", { note: `node ${nodeId} has unknown type ${type}` });
  }, [logger, nodeId, type]);
}

export const unsupportedMessage = () => userMessage("NAV-TYPE");
