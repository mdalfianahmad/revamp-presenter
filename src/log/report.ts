/**
 * Show-and-log (US-003-AC1, AC2): `report` returns the message the host shows and appends one
 * log line. Nothing else builds an error sentence.
 */
import type { HostBridge } from "../platform/bridge";
import type { Clock } from "./clock";
import { userMessage, type ErrorCode, type ErrorDetail } from "./errors";
import { formatLogLine } from "./format";

export interface Logger {
  /** Returns "<sentence> Code <CODE>." and appends one log line. Never throws. */
  report(code: ErrorCode, detail?: ErrorDetail): string;
}

export function createLogger(bridge: Pick<HostBridge, "logAppend">, clock: Clock): Logger {
  return {
    report(code, detail) {
      const line = formatLogLine(clock.now(), code, detail);
      // A log write that fails must not become a second failure for the user.
      try {
        bridge.logAppend(line).catch(() => undefined);
      } catch {
        // A bridge that throws synchronously is treated the same way.
      }
      return userMessage(code);
    },
  };
}
