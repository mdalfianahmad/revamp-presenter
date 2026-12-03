/** React access to the logger, so a component can show an error and log it in one call. */
import { createContext, useContext, type ReactNode } from "react";
import type { Logger } from "./report";

const LoggerContext = createContext<Logger | null>(null);

export function LoggerProvider({ logger, children }: { logger: Logger; children: ReactNode }) {
  return <LoggerContext.Provider value={logger}>{children}</LoggerContext.Provider>;
}

export function useLogger(): Logger {
  const logger = useContext(LoggerContext);
  if (!logger) throw new Error("useLogger needs a LoggerProvider");
  return logger;
}
