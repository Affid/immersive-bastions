import type { CardChoice, OrderChoice } from "../domain/adoption.ts";
import { isGardenType, type GardenType } from "../domain/modes.ts";

/**
 * The adoption wizard's form, read into one request per character
 * (docs/PLAN.md 8.10). Each list's name says what it decides:
 * `o|character|room|order`, `c|character|message`, `s|character|actor` and
 * `g|character|room|slot`. "Decide later", "Leave" and an empty Garden
 * type are not sent.
 */

export interface FormField {
  readonly name: string;
  readonly value: string;
}

/** The request for one character, before the GM's client reads it. */
export interface DraftRequest {
  readonly characterUuid: string;
  readonly orders: { facilityId: string; order: string; choice: OrderChoice }[];
  readonly cards: { messageId: string; choice: CardChoice }[];
  readonly link: string[];
  readonly gardens: { facilityId: string; types: GardenType[] }[];
}

const SEPARATOR = "|";

/** A list's name from its parts. */
export const fieldName = (...parts: readonly string[]): string =>
  parts.join(SEPARATOR);

const draft = (characterUuid: string): DraftRequest => ({
  characterUuid,
  orders: [],
  cards: [],
  link: [],
  gardens: [],
});

function addGarden(
  request: DraftRequest,
  facilityId: string,
  type: GardenType,
): DraftRequest {
  const found = request.gardens.find((g) => g.facilityId === facilityId);
  const gardens = found
    ? request.gardens.map((g) =>
        g === found ? { facilityId, types: [...g.types, type] } : g,
      )
    : [...request.gardens, { facilityId, types: [type] }];
  return { ...request, gardens };
}

function withField(request: DraftRequest, field: FormField): DraftRequest {
  const [kind, , id, extra = ""] = field.name.split(SEPARATOR);
  const value = field.value;
  if (!id) return request;
  if (kind === "o" && value !== "later")
    return {
      ...request,
      orders: [
        ...request.orders,
        { facilityId: id, order: extra, choice: value as OrderChoice },
      ],
    };
  if (kind === "c")
    return {
      ...request,
      cards: [...request.cards, { messageId: id, choice: value as CardChoice }],
    };
  if (kind === "s" && value === "link")
    return { ...request, link: [...request.link, id] };
  if (kind === "g" && isGardenType(value)) return addGarden(request, id, value);
  return request;
}

/** One request per character that has something to send, in form order. */
export function requestsFrom(
  fields: readonly FormField[],
): readonly DraftRequest[] {
  const byCharacter = new Map<string, DraftRequest>();
  for (const field of fields) {
    const character = field.name.split(SEPARATOR)[1];
    if (!character) continue;
    const before = byCharacter.get(character) ?? draft(character);
    byCharacter.set(character, withField(before, field));
  }
  return [...byCharacter.values()].filter(
    (r) =>
      r.orders.length + r.cards.length + r.link.length + r.gardens.length > 0,
  );
}
