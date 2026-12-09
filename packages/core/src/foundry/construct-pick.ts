import { MODULE_ID } from "../constants.ts";
import {
  CONSTRUCTS,
  constructUuids,
  type Construct,
} from "../domain/constructs.ts";
import { CONSTRUCT_FORGE } from "../domain/khorvaire-rooms.ts";
import { recruitCosts, type RecruitChoice } from "../domain/recruit.ts";
import { creatureTraits } from "./creatures.ts";
import type { FoundryPort } from "./port.ts";
import {
  issueChosen,
  type ChooseDeps,
  type PickDeps,
  type RecruitActivity,
} from "./recruit-issue.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The Construct Forge's Recruit (Forge of the Artificer,
 * docs/PLAN-KHORVAIRE-ROOMS.md 4.2): the module's own list instead of
 * dnd5e's browser, asked in the `outcome-ask` chunk with its rows handed
 * over. The choice is the construct's uuid in the first pack that has
 * it, so the rest goes as for a Menagerie's creature.
 */

const T = `${MODULE_ID}.constructs`;

/** One row of the list: a construct, its days and gold. */
export interface ConstructOption {
  readonly id: string;
  readonly name: string;
  readonly days: number;
  readonly gold: number;
  /** Why it can't be chosen: the module that brings it; none when it can. */
  readonly needs?: string;
}

export interface ConstructQuestion {
  /** The room's name. */
  readonly room: string;
  readonly options: readonly ConstructOption[];
}

type CreatureChoice = Extract<RecruitChoice, { readonly kind: "creature" }>;

/** The construct's uuid in the first pack that has it; none when none does. */
function sourceOf(construct: Construct, port: FoundryPort): string | undefined {
  return constructUuids(construct).find((uuid) =>
    Boolean(port.fromUuidSync(uuid)),
  );
}

const nameOf = (construct: Construct, port: FoundryPort): string =>
  port.localize(`${T}.name.${construct.key}`);

/** The list for the dialog, a row disabled when no pack has it. */
export function constructQuestion(
  facility: FacilityItem,
  port: FoundryPort,
): ConstructQuestion {
  const options = CONSTRUCTS.map((c): ConstructOption => ({
    id: c.id,
    name: nameOf(c, port),
    days: c.days,
    gold: c.gold,
    ...(sourceOf(c, port)
      ? {}
      : { needs: port.localize(`${T}.needs.${c.needs}`) }),
  }));
  return { room: facility.name, options };
}

/** The construct as its pack has it, as a creature room's choice. */
async function choiceOf(
  construct: Construct,
  uuid: string,
  port: FoundryPort,
): Promise<CreatureChoice | null> {
  const source = (await port.fromUuid(uuid)) as { name?: unknown } | null;
  const { size, cr } = creatureTraits(source);
  const name = nameOf(construct, port);
  if (typeof size !== "string" || typeof cr !== "number") {
    port.notify("warn", port.localize(`${T}.missing`, { name }));
    return null;
  }
  const own = typeof source?.name === "string" ? source.name : "";
  return { kind: "creature", sourceUuid: uuid, name: own || name, size, cr };
}

/** A construct picked in the Forge's list; null when closed or not there. */
export async function chooseConstruct(
  facility: FacilityItem,
  deps: ChooseDeps,
): Promise<CreatureChoice | null> {
  if (!deps.outcomeAsk) return null;
  const ask = await deps.outcomeAsk();
  const id = await ask.askConstruct(
    constructQuestion(facility, deps.port),
    deps.port,
  );
  const construct = CONSTRUCTS.find((c) => c.id === id);
  const uuid = construct ? sourceOf(construct, deps.port) : undefined;
  return construct && uuid ? choiceOf(construct, uuid, deps.port) : null;
}

/** Picks the construct, then issues Recruit at its own days and gold. */
export async function pickConstruct(
  activity: RecruitActivity,
  facility: FacilityItem,
  deps: PickDeps,
): Promise<void> {
  const choice = await chooseConstruct(facility, deps);
  if (!choice) return;
  const costs = recruitCosts(CONSTRUCT_FORGE, choice, deps.port.turnDays());
  await issueChosen(activity, facility, choice, costs, deps.port);
}
