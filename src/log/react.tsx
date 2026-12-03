// STUB (US-003 test-first rewrite): same exports, no behaviour.
import type { ReactNode } from "react";
import type { Logger } from "./report";

export function LoggerProvider({ children }: { logger: Logger; children: ReactNode }) {
  return <>{children}</>;
}

export function useLogger(): Logger {
  return { report: () => "" };
}
