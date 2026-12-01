import type { FacilityKind } from "../domain/next-steps.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Chooses a facility for the character through dnd5e's own picker, the
 * one its Bastion tab runs: the character sheet's `findItem` action,
 * given what dnd5e's button would carry. dnd5e checks that the sheet can
 * be edited, offers the facilities the level allows and adds the one
 * chosen.
 */

interface ActionSheet {
  readonly options?: { readonly actions?: Readonly<Record<string, unknown>> };
}

type Action = (this: unknown, event: Event, target: object) => unknown;

function findItemOf(sheet: ActionSheet | undefined): Action | undefined {
  const action = sheet?.options?.actions?.findItem;
  const handler =
    typeof action === "function"
      ? action
      : (action as { handler?: unknown } | undefined)?.handler;
  return typeof handler === "function" ? (handler as Action) : undefined;
}

export function chooseFacility(
  character: ActorDocument,
  kind: FacilityKind,
  event: Event,
  onError: (error: unknown) => void,
): void {
  const sheet = (character as { sheet?: ActionSheet }).sheet;
  const findItem = findItemOf(sheet);
  if (!findItem) return;
  const target = { dataset: { itemType: "facility", facilityType: kind } };
  try {
    Promise.resolve(findItem.call(sheet, event, target)).catch(onError);
  } catch (error: unknown) {
    onError(error);
  }
}
