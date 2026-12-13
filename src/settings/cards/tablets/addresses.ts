/**
 * What the Tablet displays card lists for a remote status (US-053-AC2, AC3, AC5; US-056-AC4):
 * the name address first (the one to save on the tablets), then one number address per network.
 * Pure: no React, no bridge.
 */
import type { RemoteStatus } from "../../../platform/bridge";
import { fillMessage } from "../../../slides/strings";
import { userMessage } from "../../../log/errors";

export interface TabletAddress {
  url: string;
  /** `name`: `http://<remote.name>.local:<port>/`; `number`: `http://<address>:<port>/`. */
  kind: "name" | "number";
}

export const nameAddress = (name: string, port: number) => `http://${name}.local:${port}/`;
export const numberAddress = (address: string, port: number) => `http://${address}:${port}/`;

/** The addresses to list: none unless running on at least one network. */
export function addressList(status: RemoteStatus | null): TabletAddress[] {
  if (!status || !status.running || status.addresses.length === 0) return [];
  const numbers = status.addresses.map((a): TabletAddress => ({ url: numberAddress(a, status.port), kind: "number" }));
  return status.name !== null ? [{ url: nameAddress(status.name, status.port), kind: "name" }, ...numbers] : numbers;
}

/** The sentence the card shows for a status's error, or null. */
export function statusMessage(status: RemoteStatus | null): string | null {
  if (!status || status.error === null) return null;
  if (status.error === "REMOTE-PORT") return fillMessage(userMessage("REMOTE-PORT"), { port: status.port });
  return userMessage(status.error);
}
