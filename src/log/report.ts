/**
 * Reporting a user-visible error: returns the message to show and writes one log line
 * (US-003-AC1, AC2). The caller shows the returned message; nothing else builds an error
 * sentence.
 */
import type { HostBridge } from "../platform/bridge";
import type { Clock } from "./clock";
import { userMessage, type ErrorCode, type ErrorDetail } from "./errors";
import { formatLogLine } from "./format";

export interface Logger {
  /** Show-and-log: returns "<sentence> Code <CODE>." and appends one log line. */
  report(code: ErrorCode, detail?: ErrorDetail): string;
}

export function createLogger(bridge: Pick<HostBridge, "logAppend">, clock: Clock): Logger {
  return {
    report(code, detail) {
      const line = formatLogLine(clock.now(), code, detail);
      // A failure to write the log must never become a second user-visible failure.
      bridge.logAppend(line).catch(() => undefined);
      return userMessage(code);
    },
  };
}
