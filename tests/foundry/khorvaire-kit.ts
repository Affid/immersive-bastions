// Shared steps for the Forge of the Artificer rooms' end-to-end specs
// (docs/PLAN.md 8.13): a GM and a player in two browsers and a hero made
// by hand; a bastion turn on fixed dice; orders
// issued as from the sheet, with or without dnd5e's dialog; rests; the
// Bastion window and its room modes; the settings as the specs need them,
// put back afterwards; and cleaning up all a spec made.
import { expect, type Locator, type Page } from "@playwright/test";
import type { Visitor } from "./world.ts";

export const M = "immersive-bastions";
export const DAY = 86_400;
/** A die face f of n comes from u with ceil((1 - u) * n) = f. */
export const D6_SIX = 0.001;
/** The module's own d100 (the event table cleared): 54 is an Attack. */
export const ATTACK = 0.465;
/** Every die past the list rolls a 1: a d100 of 1 is All Is Well. */
export const ONES = 0.999;

/** The two users and the hero a spec plays with. */
export interface Table {
  readonly gm: Visitor;
  readonly player: Visitor;
  readonly heroId: string;
  readonly heroUuid: string;
}

/** What a page script needs of the table: the hero's id and uuid. */
export const ids = (t: Table) => ({ heroId: t.heroId, heroUuid: t.heroUuid });

export function evaluate<T>(
  page: Page,
  script: string,
  arg: unknown = null,
): Promise<T> {
  // The script is a function body run in the page, where Foundry's
  // globals are in scope; `arg` is its argument, passed as JSON.
  return page.evaluate<T>(
    `(async (arg) => { ${script} })(${JSON.stringify(arg)})`,
  );
}

export async function waitFor(
  page: Page,
  script: string,
  arg: unknown,
): Promise<void> {
  await expect
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 30_000 })
    .toBe(true);
}

/**
 * The hero, its bastion, the GM's records, the waiting research, its
 * cards, rest cards and charms, in a page; `arg` carries `heroId`.
 */
export const HERO = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero?.getFlag("${M}", "bastionActor") ?? "");
  const records = bastion?.getFlag("${M}", "orderRecords") ?? {};
  const requests = Object.values(bastion?.getFlag("${M}", "researchRequests") ?? {});
  const room = (id) => hero.items.get(id);
  const cards = game.messages.contents.filter((m) => m.getFlag("${M}", "actorUuid") === hero?.uuid);
  const said = (text) => cards.some((m) => m.content.includes(text));
  const rests = cards.filter((m) => m.getFlag("${M}", "card") === "rest");
  const events = cards.filter((m) => m.getFlag("${M}", "card") === "event");
  const charms = () => hero.items.filter((i) => i.getFlag("${M}", "restItem")?.kind === "charm")
    .map((i) => i.getFlag("${M}", "restItem").key).sort().join();
`;

const RESTORE_DICE = `if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`;

const CLOSE_WINDOWS = `
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
`;

/**
 * Only the spec's own, by the name its actors start with: their cards,
 * lore journals, actors and folders, and their bastions' entries in the
 * GM's state.
 */
export const cleanScript = (prefix: string): string => `
  ${RESTORE_DICE}
  ${CLOSE_WINDOWS}
  const ours = game.actors.filter((a) => a.name.startsWith(${JSON.stringify(prefix)}));
  const heroes = new Set(ours.map((a) => a.uuid));
  const heroIds = new Set(ours.map((a) => a.id));
  const bastionIds = ours.map((a) => a.getFlag("${M}", "bastionActor")).filter(Boolean);
  const said = game.messages.filter((m) => heroes.has(m.getFlag("${M}", "actorUuid")) || heroIds.has(m.speaker?.actor));
  if (said.length > 0) await ChatMessage.deleteDocuments(said.map((m) => m.id));
  const own = game.actors.filter((a) => heroes.has(a.getFlag("${M}", "ownerUuid")));
  for (const id of own.map((a) => a.getFlag("${M}", "loreJournal")).filter(Boolean))
    await game.journal.get(id)?.delete();
  for (const a of [...ours, ...own]) if (game.actors.has(a.id)) await a.delete();
  for (const f of game.folders.filter((f) => heroes.has(f.getFlag("${M}", "folderOf")))) await f.delete();
  for (const f of game.folders.filter((f) => f.getFlag("${M}", "loreFolder") && f.contents.length === 0))
    await f.delete();
  const state = game.settings.get("${M}", "bastionState") ?? {};
  if (bastionIds.some((id) => id in state))
    await game.settings.set("${M}", "bastionState",
      Object.fromEntries(Object.entries(state).filter(([id]) => !bastionIds.includes(id))));
`;

/**
 * The settings as they were, returned as `saved`, then as the specs need
 * them: events apply at once from the module's own d100, none at a quiet
 * turn's end, staff hired, bastions on.
 */
export const SETTINGS = `
  const plain = (s) => foundry.utils.deepClone(s.toObject?.() ?? s);
  const saved = {
    table: game.settings.get("${M}", "eventTable"),
    confirm: game.settings.get("${M}", "confirmEvents"),
    rollOnAuto: game.settings.get("${M}", "rollOnAutoMaintain"),
    autoStaff: game.settings.get("${M}", "autoStaff"),
    renown: game.settings.get("dnd5e", "renownScore"),
    bastions: plain(game.settings.get("dnd5e", "bastionConfiguration")),
  };
  await game.settings.set("${M}", "eventTable", "");
  await game.settings.set("${M}", "confirmEvents", false);
  await game.settings.set("${M}", "rollOnAutoMaintain", false);
  await game.settings.set("${M}", "autoStaff", true);
  if (!saved.bastions.enabled)
    await game.settings.set("dnd5e", "bastionConfiguration", { ...saved.bastions, enabled: true });
`;

/** Puts back what `SETTINGS` saved, from `arg.saved`. */
export const RESTORE_SETTINGS = `
  const saved = arg.saved;
  await game.settings.set("${M}", "eventTable", saved.table);
  await game.settings.set("${M}", "confirmEvents", saved.confirm);
  await game.settings.set("${M}", "rollOnAutoMaintain", saved.rollOnAuto);
  await game.settings.set("${M}", "autoStaff", saved.autoStaff);
  await game.settings.set("dnd5e", "renownScore", saved.renown);
  await game.settings.set("dnd5e", "bastionConfiguration", saved.bastions);
`;

/** Fixes every die on the GM's page; past the list, every die rolls a 1. */
export const fixDice = (t: Table, values: readonly number[]): Promise<void> =>
  evaluate(
    t.gm.page,
    `globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    const queue = [...arg];
    CONFIG.Dice.randomUniform = () => queue.shift() ?? ${String(ONES)};`,
    values,
  );

/** The GM's turn count of the hero's bastion. */
const turnCount = (t: Table): Promise<number> =>
  evaluate<number>(
    t.gm.page,
    `${HERO} return game.settings.get("${M}", "bastionState")?.[bastion.id]?.turn ?? 0;`,
    ids(t),
  );

/**
 * A bastion turn passes for the hero on the GM's client, with these dice;
 * done when the GM's client has closed the turn.
 */
export async function endTurn(
  t: Table,
  dice: readonly number[] = [],
): Promise<void> {
  await fixDice(t, dice);
  const turn = await turnCount(t);
  await evaluate(
    t.gm.page,
    `await game.time.advance(7 * ${String(DAY)});
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ids(t),
  );
  await expect
    .poll(() => turnCount(t), { timeout: 30_000 })
    .toBeGreaterThan(turn);
}

/** Issues an order on the player's page through dnd5e's use, no dialog. */
export const issue = (
  t: Table,
  roomId: string,
  order: string,
): Promise<boolean> =>
  evaluate<boolean>(
    t.player.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.roomId);
    const a = f.system.activities.find((x) => x.type === "order" && x.order === arg.order);
    return !!(await a.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {}));`,
    { heroId: t.heroId, roomId, order },
  );

/** The GM's client recorded the room's order, issued at this world time. */
export const recorded = (
  t: Table,
  roomId: string,
  order: string,
): Promise<void> =>
  waitFor(
    t.gm.page,
    `${HERO} const record = records[arg.roomId];
    return room(arg.roomId).system.progress.order === arg.order && record?.order === arg.order
      && record.issuedAt === game.time.worldTime;`,
    { heroId: t.heroId, roomId, order },
  );

/** Issues the order on the player's page; the GM's client records it. */
export async function issueRecorded(
  t: Table,
  roomId: string,
  order: string,
): Promise<void> {
  expect(await issue(t, roomId, order)).toBe(true);
  await recorded(t, roomId, order);
}

/** The player uses a room's order as from the sheet, dnd5e's dialog and all. */
export const useOrder = (
  t: Table,
  roomId: string,
  order: string,
): Promise<void> =>
  evaluate(
    t.player.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.roomId);
    f.system.activities.find((a) => a.type === "order" && a.order === arg.order).use();`,
    { heroId: t.heroId, roomId, order },
  );

export const dialogNamed = (page: Page, text: string): Locator =>
  page.locator("dialog.application").filter({ hasText: text }).last();

/** A notification on the page with this text. */
export async function notified(page: Page, text: string): Promise<void> {
  await expect(
    page.locator("#notifications .notification", { hasText: text }).first(),
  ).toBeVisible();
}

/**
 * A long rest on the player's page, at the bastion (the dialog's box
 * ticked) or not; with `card`, done when the rest's card has arrived.
 */
export async function longRest(
  t: Table,
  atBastion: boolean,
  card = atBastion,
): Promise<void> {
  const before = await evaluate<number>(
    t.gm.page,
    `${HERO} return rests.length;`,
    ids(t),
  );
  await evaluate(
    t.player.page,
    `await game.actors.get(arg.heroId).longRest({ dialog: false, chat: false,
      advanceTime: false, newDay: false, "${M}": { atBastion: arg.atBastion } });`,
    { heroId: t.heroId, atBastion },
  );
  if (card)
    await waitFor(t.gm.page, `${HERO} return rests.length > arg.before;`, {
      heroId: t.heroId,
      before,
    });
}

/** The newest rest card's text. */
export const lastRest = (t: Table): Promise<string> =>
  evaluate<string>(
    t.gm.page,
    `${HERO} return rests.at(-1)?.content ?? "";`,
    ids(t),
  );

/** The hero's Bastion window on a page, on this tab. */
export async function openTab(
  t: Table,
  page: Page,
  tab: string,
): Promise<Locator> {
  await evaluate(
    page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, arg.tab);`,
    { heroUuid: t.heroUuid, tab },
  );
  const window = page.locator(`#${M}-bastion-${t.heroId}`);
  await expect(window.locator(`[data-ib-panel="${tab}"]`)).toBeVisible({
    timeout: 15_000,
  });
  return window;
}

export const closeWindows = (page: Page): Promise<void> =>
  evaluate(page, CLOSE_WINDOWS);

/**
 * The player picks a one-slot room mode on the Facilities tab and saves
 * it, confirming the dialog that says it stays.
 */
export async function pickMode(
  t: Table,
  roomId: string,
  value: string,
  confirmTitle: string,
): Promise<void> {
  const window = await openTab(t, t.player.page, "facilities");
  await window
    .locator(`select[data-ib-mode-of="${roomId}"]`)
    .first()
    .selectOption(value);
  await window.locator(`[data-ib-room-mode="${roomId}"]`).click();
  const confirm = dialogNamed(t.player.page, confirmTitle);
  await expect(confirm).toBeVisible({ timeout: 15_000 });
  await confirm.locator("button[data-action='yes']").click();
}

/** Sets where the owner is, through the module's api, on the GM's page. */
export const setAway = (t: Table, away: boolean): Promise<void> =>
  evaluate(
    t.gm.page,
    `await game.modules.get("${M}").api.bastion.setPresence(arg.heroUuid,
      { away: arg.away, canCommunicate: arg.away, outOfCommission: false });`,
    { heroUuid: t.heroUuid, away },
  );

export function expectNoErrors(t: Table): void {
  expect(t.player.errors).toEqual([]);
  expect(t.gm.errors).toEqual([]);
}
