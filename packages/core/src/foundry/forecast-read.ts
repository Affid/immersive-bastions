import { MODULE_ID } from "../constants.ts";
import {
  forecastBastion,
  type BastionForecast,
  type FacilityInput,
  type TradeInput,
} from "../domain/forecast.ts";
import { gmAnswers } from "../domain/event-choices.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { findBastionActor, hasFacilities } from "./bastion-actor.ts";
import { readLedger, readTurnRecord } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { pendingOf, roomHold } from "./room-store.ts";
import { presenceOf, type TurnDeps } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

export type ForecastDeps = Pick<TurnDeps, "port" | "settings" | "gm">;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

/** dnd5e's trade data, checked; anything odd reads as nothing pending. */
function readTrade(system: unknown): TradeInput | undefined {
  const trade = isRecord(system) ? system.trade : undefined;
  if (!isRecord(trade)) return undefined;
  const pending = isRecord(trade.pending) ? trade.pending : {};
  const stock = isRecord(trade.stock) ? trade.stock : {};
  const { operation } = pending;
  return {
    operation: operation === "buy" || operation === "sell" ? operation : null,
    value: typeof pending.value === "number" ? count(pending.value) : null,
    creatures: Array.isArray(pending.creatures) ? pending.creatures.length : 0,
    stock: count(stock.value),
    profit: count(trade.profit),
  };
}

function itemName(uuid: string, port: FoundryPort): string {
  const found = port.fromUuidSync(uuid);
  const name = isRecord(found) ? found.name : undefined;
  return typeof name === "string"
    ? name
    : port.localize(`${MODULE_ID}.console.unknownItem`);
}

/** A facility as the forecast reads it. */
export function readFacility(
  facility: FacilityItem,
  port: FoundryPort,
): FacilityInput {
  const { system } = facility;
  const hold = roomHold(facility, port);
  const { value, max, order } = system.progress;
  const trade = readTrade(system);
  return {
    id: facility.id,
    name: facility.name,
    special: system.type.value !== "basic",
    disabled: system.disabled,
    awaitingPayment: hold.awaitingPayment || hold.held,
    lockedResults: hold.locked !== undefined,
    progress: { value, max, order },
    craft: system.craft.item
      ? {
          itemName: itemName(system.craft.item, port),
          quantity: system.craft.quantity,
        }
      : null,
    ...(trade ? { trade } : {}),
  };
}

const facilitiesOf = (character: ActorDocument): FacilityItem[] =>
  character.items.filter(isFacility) as FacilityItem[];

/** What the next turn does to the character's bastion; none without one. */
export function readForecast(
  character: ActorDocument,
  deps: ForecastDeps,
): BastionForecast | undefined {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return undefined;
  const settings = deps.settings();
  const gm = deps.gm.get(bastion.id);
  const facilities = facilitiesOf(character);
  return forecastBastion({
    record: { ...readTurnRecord(bastion), idleTurns: gm.idleTurns },
    presence: presenceOf(bastion, deps),
    options: {
      autoMaintain: settings.autoMaintain,
      rollOnAutoMaintain: settings.rollOnAutoMaintain,
      neglect: settings.neglect,
      ownerLevel: character.system.details?.level ?? 1,
    },
    eventRolled: gm.rolledFor === gm.turn,
    abandoned: gm.abandoned,
    ledger: readLedger(bastion),
    undelivered: facilities.filter((f) => pendingOf(bastion, f.id).length > 0)
      .length,
    facilities: facilities.map((f) => readFacility(f, deps.port)),
    days: deps.port.turnDays(),
    // The owner's choices; a held event waits for the GM (console-view.ts).
    choices: Object.values(readEventChoices(bastion)).filter(
      (choice) => !gmAnswers(choice.kind),
    ).length,
  });
}

export interface ConsoleRow {
  readonly uuid: string;
  readonly name: string;
  /** Absent while the character's bastion actor isn't set up. */
  readonly forecast?: BastionForecast;
}

/** Every character with facilities, by name, with its forecast. */
export function consoleRows(deps: ForecastDeps): readonly ConsoleRow[] {
  return deps.port
    .characters()
    .filter(hasFacilities)
    .map((character) => {
      const forecast = readForecast(character, deps);
      return {
        uuid: character.uuid,
        name: character.name,
        ...(forecast ? { forecast } : {}),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
