import { MODULE_ID } from "../constants.ts";
import { isDrink } from "../domain/modes.ts";
import { BENEFIT_ACTION } from "./benefit-wiring.ts";
import { tellOutcome } from "./chat.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { Choosable, OutcomeAsk } from "./research-ask.ts";
import type { ActorDocument } from "./types.ts";

/**
 * "Pour" on the Pub's card (docs/PLAN.md 8.6, M6 part 2): the drinker is
 * picked among the player characters in the `outcome-ask` chunk's dialog,
 * then the active GM's client checks and pours.
 */
export interface PourDeps {
  readonly port: FoundryPort;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly outcomeAsk?: () => Promise<OutcomeAsk>;
}

const OWNER = 3;

/** Characters a player owns: the party who might drink. */
function partyOf(port: FoundryPort): readonly Choosable[] {
  return port
    .characters()
    .filter((c) =>
      Object.entries(c.ownership).some(
        ([user, level]) =>
          user !== "default" && level >= OWNER && port.isPlayer(user),
      ),
    )
    .map((c) => ({ uuid: c.uuid, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function pourDrink(
  character: ActorDocument,
  roomId: string,
  drink: string,
  deps: PourDeps,
): Promise<void> {
  if (!isDrink(drink) || !deps.outcomeAsk) return;
  const ask = await deps.outcomeAsk();
  const name = deps.port.localize(`${MODULE_ID}.modes.drink.${drink}`);
  const target = await ask.askDrinker(
    { drink: name, characters: partyOf(deps.port) },
    deps.port,
  );
  if (!target) return;
  const answer = await deps.askGm(BENEFIT_ACTION, {
    characterUuid: character.uuid,
    action: "pour",
    facilityId: roomId,
    drink,
    targetUuid: target,
  });
  tellOutcome(answer, `${MODULE_ID}.benefits.outcome`, deps.port);
}
