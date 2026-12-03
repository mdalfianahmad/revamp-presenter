// STUB (US-003 test-first rewrite): same exports, no behaviour.
import type { HostBridge } from "../platform/bridge";
import type { Clock } from "./clock";
import type { ErrorCode, ErrorDetail } from "./errors";

export interface Logger {
  report(code: ErrorCode, detail?: ErrorDetail): string;
}

export function createLogger(_bridge: Pick<HostBridge, "logAppend">, _clock: Clock): Logger {
  return { report: () => "" };
}
