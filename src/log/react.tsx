/** React access to the logger, so a component can show an error and log it in one call. */
import { createContext, useContext, type ReactNode } from "react";
import type { Logger } from "./report";

const Ctx = createContext<Logger | null>(null);

export function LoggerProvider({ logger, children }: { logger: Logger; children: ReactNode }) {
  return <Ctx.Provider value={logger}>{children}</Ctx.Provider>;
}

export function useLogger(): Logger {
  const logger = useContext(Ctx);
  if (!logger) throw new Error("useLogger needs a LoggerProvider");
  return logger;
}
