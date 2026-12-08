import { MODULE_ID } from "../constants.ts";
import type { FoundryPort } from "./port.ts";

/** The refusals the GM's client and the asking side can give. */
const KNOWN: ReadonlySet<string> = new Set([
  "off-tap",
  "away",
  "already",
  "no-gm",
  "no-query",
  "timeout",
  "failed",
  "malformed",
  "forbidden",
  "not-active-gm",
  "missing",
  "no-bastion",
  "no-card",
  "recorded",
  "not-running",
  "caps",
  "unlisted",
  "bad-recruit",
  "busy",
  "stale",
  "locked",
  "gm-only",
  "out-of-commission",
]);

/** Refusals of the request itself, not of what it asked for. */
const TRANSPORT: ReadonlySet<string> = new Set([
  "no-gm",
  "no-query",
  "timeout",
  "failed",
  "malformed",
  "not-active-gm",
]);

/** Whether a code says the request didn't reach or suit the GM's client. */
export function isTransportRefusal(code: string): boolean {
  return TRANSPORT.has(code);
}

/** A refusal in the player's words; an unknown code reads as a failure. */
export function refusalText(
  code: string,
  port: Pick<FoundryPort, "localize">,
  facility = "",
): string {
  const key = KNOWN.has(code) ? code : "failed";
  return port.localize(`${MODULE_ID}.gm.refused.${key}`, { facility });
}
