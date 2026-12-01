import { MODULE_ID } from "../constants.ts";
import { isItemUuid, pickOf, type CharmPicks } from "../domain/charm-items.ts";
import { CHARM_KEYS, isCharmKey, type CharmKey } from "../domain/charms.ts";
import type { FoundryPort } from "./port.ts";

/**
 * The charm items window's rows and fields (docs/PLAN.md 8.6, M6 part 3):
 * what each charm uses now, and the GM's typed or dropped uuids checked
 * before a save. A row that isn't an item's uuid, or names nothing, is
 * marked; a picked item whose cast names a spell that can't be found
 * saves with a warning.
 */
export interface CharmRow {
  readonly key: CharmKey;
  readonly label: string;
  /** The field's text: what the GM typed, else the saved uuid. */
  readonly value: string;
  /** The saved item's name, "built in" or "missing". */
  readonly current: string;
  /** The module's own charm, a saved item, or a saved item that's gone. */
  readonly state: CharmState;
  /** The saved item's picture. */
  readonly img?: string;
  readonly invalid: boolean;
}

export type CharmState = "own" | "item" | "missing";

export interface CharmItemsView {
  readonly rows: readonly CharmRow[];
}

export interface CharmField {
  readonly name: string;
  readonly value: string;
}

export interface CharmFieldsRead {
  readonly picks: CharmPicks;
  readonly invalid: readonly string[];
  readonly warnings: readonly string[];
}

type Port = Pick<FoundryPort, "fromUuid" | "localize">;

const T = `${MODULE_ID}.charmItems`;

interface ItemLike {
  readonly documentName?: unknown;
  readonly name?: unknown;
  readonly img?: unknown;
  toObject?(): unknown;
}

async function loadItem(uuid: string, port: Port): Promise<ItemLike | null> {
  const doc = (await port.fromUuid(uuid)) as ItemLike | null;
  return doc?.documentName === "Item" ? doc : null;
}

const charmName = (key: CharmKey, port: Port): string =>
  port.localize(`${MODULE_ID}.rests.charm.${key}.name`);

/** The spell uuids the item's cast activities name. */
function castSpells(item: ItemLike): readonly string[] {
  const data = item.toObject?.() as
    { system?: { activities?: Record<string, unknown> } } | undefined;
  return Object.values(data?.system?.activities ?? {}).flatMap((raw) => {
    const a = raw as { type?: unknown; spell?: { uuid?: unknown } } | null;
    const uuid = a?.type === "cast" ? a.spell?.uuid : undefined;
    return typeof uuid === "string" && uuid !== "" ? [uuid] : [];
  });
}

async function spellWarning(
  key: CharmKey,
  item: ItemLike,
  port: Port,
): Promise<string | undefined> {
  for (const uuid of castSpells(item))
    if (!(await port.fromUuid(uuid)))
      return port.localize(`${T}.spellMissing`, {
        item: typeof item.name === "string" ? item.name : "",
        charm: charmName(key, port),
      });
  return undefined;
}

export async function readCharmFields(
  fields: readonly CharmField[],
  port: Port,
): Promise<CharmFieldsRead> {
  const picks: Partial<Record<CharmKey, string>> = {};
  const invalid: string[] = [];
  const warnings: string[] = [];
  for (const field of fields) {
    const value = field.value.trim();
    if (!isCharmKey(field.name) || value === "") continue;
    const item = isItemUuid(value) ? await loadItem(value, port) : null;
    if (!item) {
      invalid.push(field.name);
      continue;
    }
    picks[field.name] = value;
    const warning = await spellWarning(field.name, item, port);
    if (warning) warnings.push(warning);
  }
  return { picks: Object.freeze(picks), invalid, warnings };
}

type Current = Pick<CharmRow, "current" | "state" | "img">;

async function currentOf(
  uuid: string | undefined,
  port: Port,
): Promise<Current> {
  if (!uuid) return { current: port.localize(`${T}.builtIn`), state: "own" };
  const item = await loadItem(uuid, port);
  if (typeof item?.name !== "string")
    return { current: port.localize(`${T}.missing`), state: "missing" };
  return {
    current: item.name,
    state: "item",
    ...(typeof item.img === "string" && item.img ? { img: item.img } : {}),
  };
}

/** The rows: saved picks, what the GM typed (kept while refused), marks. */
export async function charmItemsView(
  picks: CharmPicks,
  typed: Readonly<Record<string, string>> | undefined,
  invalid: readonly string[],
  port: Port,
): Promise<CharmItemsView> {
  const rows = await Promise.all(
    CHARM_KEYS.map(async (key): Promise<CharmRow> => {
      const saved = pickOf(picks, key);
      const own = typed && Object.hasOwn(typed, key) ? typed[key] : undefined;
      return {
        key,
        label: charmName(key, port),
        value: own ?? saved ?? "",
        ...(await currentOf(saved, port)),
        invalid: invalid.includes(key),
      };
    }),
  );
  return { rows };
}
