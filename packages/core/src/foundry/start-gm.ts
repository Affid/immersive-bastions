import { ADOPT_ACTION, adoptAction } from "./adopt-action.ts";
import { adoptKit } from "./adopt-kit.ts";
import { meetBastions } from "./adopt-card.ts";
import { flag, FLAG } from "./flags.ts";
import {
  ensureBastionActor,
  ensureRoomContainer,
  findBastionActor,
  hasFacilities,
  syncOwnership,
} from "./bastion-actor.ts";
import { takeAction, TAKE_ACTION } from "./storage-take.ts";
import { TAKE_COINS_ACTION, takeCoinsAction } from "./take-coins-wiring.ts";
import { resumeDeliveries, type CompletionDeps } from "./completions.ts";
import {
  EVENT_ANSWER_ACTION,
  eventAnswerAction,
  settleHooks,
} from "./event-wiring.ts";
import { installFolderWatch } from "./folder-watch.ts";
import { onFacilityDeleted, syncStaffOwnership } from "./lifecycle.ts";
import { installReadyMadeClear } from "./ready-made.ts";
import { repairRooms } from "./repair.ts";
import type { GmAction } from "./gm-handlers.ts";
import { recordAction, RECORD_ACTION } from "./gm-record.ts";
import {
  depositAction,
  DEPOSIT_ACTION,
  settleAction,
  SETTLE_ACTION,
} from "./gm-settle.ts";
import { HOLD_ACTION } from "./hold-card.ts";
import { bastionToMigrate } from "./migration-check.ts";
import {
  MAINTAIN_ACTION,
  maintainAction,
  PRESENCE_ACTION,
  presenceAction,
} from "./gm-turns.ts";
import { holdAction } from "./order-audit.ts";
import { widenMenagerie } from "./creatures.ts";
import { BENEFIT_ACTION, benefitAction } from "./benefit-wiring.ts";
import { RESEARCH_ACTION, researchAction } from "./research-wiring.ts";
import { staffFacility } from "./staff.ts";
import { STAFF_ADD_ACTION, staffAddAction } from "./staff-add-action.ts";
import { CIRCLE_CAST_ACTION, circleCastAction } from "./visit-watch.ts";
import { onStaffDeparted } from "./roster.ts";
import { installSlotWatch } from "./slot-watch.ts";
import { installStorehouseWatch } from "./storehouse-watch.ts";
import { installRestItemWatch } from "./rest-items-watch.ts";
import { installOutpostWatch } from "./outpost.ts";
import { riteRecorder } from "./rite-record.ts";
import { REST_ACTION, restAction } from "./rest-wiring.ts";
import {
  ORDER_CHANGE_ACTION,
  orderChangeAction,
} from "./order-change-wiring.ts";
import { sweepPendingEvents } from "./turn-engine.ts";
import { readSettings } from "./settings.ts";
import {
  isFacility,
  type ActorDocument,
  type FacilityItem,
  type ItemDocument,
} from "./types.ts";
import {
  auditDeps,
  auditInQueue,
  categoryOfStarted,
  characterQueue,
  paymentDeps,
  rosterDeps,
  turnDeps,
  type StartEnv,
} from "./start-deps.ts";

const neverStaffed = (item: FacilityItem): boolean =>
  flag(item, FLAG.staffed) !== true &&
  (item.system.hirelings?.value.length ?? 0) === 0;

/** A facility's bastion, room and staff, as it comes to its character. */
async function setUpFacility(
  character: ActorDocument,
  item: FacilityItem,
  env: StartEnv,
  staff: boolean,
): Promise<void> {
  const bastion = await ensureBastionActor(character, env.port);
  await ensureRoomContainer(bastion, item);
  await widenMenagerie(item);
  if (staff && readSettings(env.settings).autoStaff)
    await staffFacility(character, item, env.port);
}

async function onFacilityCreated(
  item: ItemDocument,
  env: StartEnv,
): Promise<void> {
  const character = item.parent;
  if (!isFacility(item) || character?.type !== "character") return;
  await setUpFacility(character, item, env, true);
}

/**
 * A character made with its facilities (a copy, or one from a
 * compendium): Foundry fires no createItem for items made with their
 * actor, so its bastion is set up here rather than at the next login
 * (docs/PLAN.md 13, item 355). Staff that came along stays as it is. Its running
 * orders are then checked as a login checks them, with a card for each
 * costly one its own bastion never recorded.
 */
async function onCharacterCreated(
  actor: ActorDocument,
  env: StartEnv,
): Promise<void> {
  if (actor.type !== "character" || !hasFacilities(actor)) return;
  for (const item of actor.items.filter(isFacility) as FacilityItem[])
    await setUpFacility(actor, item, env, neverStaffed(item));
  await auditInQueue(actor, env);
}

/**
 * Staffs, at login, a facility never filled (built while no GM was on);
 * a place freed later stays free for the owner (setting).
 */
async function staffAll(
  characters: readonly ActorDocument[],
  env: StartEnv,
): Promise<void> {
  if (!readSettings(env.settings).autoStaff) return;
  for (const character of characters)
    for (const item of character.items.filter(isFacility) as FacilityItem[])
      if (neverStaffed(item)) await staffFacility(character, item, env.port);
}

/**
 * Brings old bastions up to the current schema, and returns the characters
 * the rest of the start may handle: a bastion still at schema 1 (its
 * migration failed, or couldn't load) waits for the next login.
 */
async function migrate(
  characters: readonly ActorDocument[],
  env: StartEnv,
): Promise<readonly ActorDocument[]> {
  const old = (c: ActorDocument): boolean => !!bastionToMigrate(c, env.port);
  if (!characters.some(old)) return characters;
  try {
    const deps = { port: env.port, gmIds: env.gmIds, onError: env.onError };
    if (env.migration) await (await env.migration())(characters, deps);
  } catch (error: unknown) {
    env.onError(error);
  }
  return characters.filter((c) => !old(c));
}

/** The GM's state forgets deleted bastion actors (docs/PLAN.md 13, 333). */
const pruneState = (env: StartEnv): Promise<void> =>
  env.gmState.prune((id) => env.port.actorKnown(id)).catch(env.onError);

/** The active GM's work at startup: bastion actors, then interrupted work. */
export async function setUp(
  env: StartEnv,
  completion: CompletionDeps,
): Promise<void> {
  await pruneState(env);
  // Before anything reads the bastions: schema 1 data moves first, and
  // schema 1 bastions, which players owned, become trusted ones.
  const characters = await migrate(
    env.port.characters().filter(hasFacilities),
    env,
  );
  // A bastion made now is a first meeting: dnd5e ran it without the module.
  const met = characters.filter((c) => !findBastionActor(c, env.port));
  for (const character of characters)
    await ensureBastionActor(character, env.port).catch(env.onError);
  await resumeDeliveries(characters, completion);
  await repairRooms(characters, paymentDeps(env));
  // One character's failed check stops none of the others.
  for (const character of characters)
    await auditInQueue(character, env, met.includes(character)).catch(
      env.onError,
    );
  // Before anything else can fail: those quiet holds need their card.
  await meetBastions(met, env).catch(env.onError);
  await sweepPendingEvents(characters, turnDeps(env));
  for (const character of characters)
    for (const item of character.items.filter(isFacility))
      await widenMenagerie(item as FacilityItem);
  await staffAll(characters, env);
  if (characters.length === 0) return;
  const services = await env.services();
  await services.raiseAllStorehouses(characters, env.onError);
  await services.outpostAll(characters, env).catch(env.onError);
  // Last: the actors made above were filed as they were made.
  await services.fileAll(characters, env.port, env.onError);
}

/** Facilities made and removed, ownership changes and the watches. */
export function listenForDocuments(env: StartEnv): void {
  const { port, hooks, onError } = env;
  // On every client: the creating one clears a book's ready-made order.
  installReadyMadeClear(hooks);
  hooks.on("createItem", (item: ItemDocument) => {
    if (port.isActiveGM()) onFacilityCreated(item, env).catch(onError);
  });
  hooks.on("createActor", (actor: ActorDocument) => {
    if (port.isActiveGM()) onCharacterCreated(actor, env).catch(onError);
  });
  hooks.on("deleteActor", () => {
    if (port.isActiveGM()) void pruneState(env);
  });
  hooks.on(
    "updateActor",
    (actor: ActorDocument, changes: { ownership?: unknown }) => {
      if (changes.ownership === undefined || actor.type !== "character") return;
      if (!port.isActiveGM()) return;
      syncOwnership(actor, port).catch(onError);
      syncStaffOwnership(actor, port.staffOf(actor)).catch(onError);
    },
  );
  hooks.on(
    "updateActor",
    (actor: ActorDocument, changes: object, _o: unknown, userId: string) => {
      onStaffDeparted(actor, changes, userId, rosterDeps(env)).catch(onError);
    },
  );
  hooks.on("deleteItem", (item: ItemDocument) => {
    const character = item.parent;
    if (
      !isFacility(item) ||
      character?.type !== "character" ||
      !port.isActiveGM()
    )
      return;
    // Same queue as this character's deliveries, so they can't overlap.
    characterQueue(character.uuid, () =>
      onFacilityDeleted(character, item, port),
    ).catch(onError);
  });
  installSlotWatch({ ...env, serial: characterQueue });
  installStorehouseWatch({ ...env, serial: characterQueue });
  installRestItemWatch(env);
  installFolderWatch(env);
  installOutpostWatch({ ...env, serial: characterQueue });
}

/** The adoption wizard's Apply, when its chunk can be loaded (8.10). */
function adoptionActions(env: StartEnv): Readonly<Record<string, GmAction>> {
  const adoption = env.adoption;
  if (!adoption) return {};
  return {
    [ADOPT_ACTION]: adoptAction(async () => (await adoption()).apply, {
      ...auditDeps(env),
      messages: env.messages,
      canUserManage: env.canUserManage,
      kit: adoptKit,
    }),
  };
}

/**
 * What the GM's client does on request (docs/PLAN.md 9). Registered in
 * `init`; requests wait for the module to start before they run, then
 * run in `characterQueue` under the character's uuid.
 */
export function gmActions(env: StartEnv): Readonly<Record<string, GmAction>> {
  const settings = () => readSettings(env.settings);
  const settle = {
    ...paymentDeps(env),
    userOwns: env.canUserManage,
    ...settleHooks(env, settings),
  };
  const turnsAsGm = { ...turnDeps(env), userOwns: env.canUserManage };
  return {
    ...adoptionActions(env),
    [HOLD_ACTION]: holdAction(auditDeps(env)),
    [MAINTAIN_ACTION]: maintainAction(turnsAsGm),
    [TAKE_ACTION]: takeAction({
      port: env.port,
      settings: () => readSettings(env.settings),
      userOwns: env.canUserManage,
    }),
    [PRESENCE_ACTION]: presenceAction(turnsAsGm),
    [RECORD_ACTION]: recordAction({
      ...paymentDeps(env),
      lookups: env.costLookups,
      categoryOf: categoryOfStarted,
      userOwns: env.canUserManage,
      message: (id) => env.messages().find((m) => m.id === id),
      rites: riteRecorder(env),
      gmIds: env.gmIds,
      gm: env.gmState,
    }),
    [SETTLE_ACTION]: settleAction(settle),
    [DEPOSIT_ACTION]: depositAction(settle),
    [TAKE_COINS_ACTION]: takeCoinsAction({ ...settle, services: env.services }),
    [CIRCLE_CAST_ACTION]: circleCastAction({
      ...settle,
      recipients: env.recipients,
      services: env.services,
    }),
    [EVENT_ANSWER_ACTION]: eventAnswerAction(
      { ...env, userOwns: env.canUserManage },
      settings,
    ),
    [RESEARCH_ACTION]: researchAction({ ...env, userOwns: env.canUserManage }),
    [BENEFIT_ACTION]: benefitAction({ ...env, userOwns: env.canUserManage }),
    [REST_ACTION]: restAction({ ...env, userOwns: env.canUserManage }),
    [STAFF_ADD_ACTION]: staffAddAction({ ...env, userOwns: env.canUserManage }),
    [ORDER_CHANGE_ACTION]: orderChangeAction({ ...env, ...turnsAsGm }),
  };
}
