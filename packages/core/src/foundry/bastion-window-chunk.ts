import { ledgerPart } from "./bastion-ledger.ts";
import { overviewPart } from "./bastion-overview.ts";
import { roomsPart } from "./bastion-rooms.ts";
import { createBastionWindows, type BastionWindows } from "./bastion-window.ts";
import type { ApplicationBase } from "./console-window.ts";
import { staffPart } from "./roster-panel.ts";
import type { BastionDeps } from "./start.ts";

/**
 * The Bastion window with its four tabs (docs/PLAN.md 8.9): the root of
 * the chunk the window loads from, so none of its tabs is in the entry.
 */
export function bastionWindows(
  base: ApplicationBase,
  deps: BastionDeps,
): BastionWindows {
  return createBastionWindows<BastionDeps>(base, deps, [
    overviewPart,
    roomsPart,
    staffPart,
    ledgerPart,
  ]);
}
