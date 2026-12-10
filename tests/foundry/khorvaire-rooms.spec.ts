// The setting books' rooms, part 3 (docs/PLAN.md 8.13), end
// to end with a GM and a player in two browsers, the Forge of the
// Artificer rooms made by hand with the book's identifiers (the book is
// never needed): the Construct Forge's list on both clients, an Animated
// Flying Sword built at 250 gp in 7 days, defending, then taken off
// defence; the Kundarak Vault's limits at levels 9 and 13, and its goods
// taken while the owner is away unless the Vault is shut; the Artificer's
// Forge's extra wand charge on a long rest at the bastion, none away; the
// Manifest Zone's plane and its charm, never twice; the Museum's study and
// its charm after a long rest, no study while held; the Dragonmark
// Outpost's renown item with dnd5e's Renown on, its slot after a long rest
// and gone after one elsewhere, House Favor refused until renown rises.
// "Confirm event effects" is off, the event table cleared, no event at a
// quiet turn's end, the dice fixed; everything is named "E2E Khorvaire"
// and deleted afterwards; the settings are put back.
import { expect, test, type Locator } from "@playwright/test";
import {
  closeWindows,
  cleanScript,
  dialogNamed,
  endTurn,
  evaluate,
  expectNoErrors,
  HERO,
  issue,
  issueRecorded,
  lastRest,
  longRest,
  M,
  notified,
  openTab,
  pickMode,
  RESTORE_SETTINGS,
  setAway,
  SETTINGS,
  useOrder,
  waitFor,
  type Table,
} from "./khorvaire-kit.ts";
import { joinWorld, type Visitor } from "./world.ts";

interface Ctx {
  heroId: string;
  heroUuid: string;
  constructForgeId: string;
  vaultId: string;
  forgeId: string;
  zoneId: string;
  museumId: string;
  outpostId: string;
  wandId: string;
  saved: Record<string, unknown>;
}

const SWORD = "Compendium.dnd5e.actors24.Actor.mmAnimatedFlying";
const BUILD = "E2E Khorvaire Construct Forge: build a construct";

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;
let t: Table;

/** The player's hero, a level 9 wizard, with six of the book's rooms and a wand. */
const MAKE = `
  const playerId = game.users.getName("Player1").id;
  const hero = await Actor.create({ name: "E2E Khorvaire Hero", type: "character",
    ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 5000 } } });
  await hero.createEmbeddedDocuments("Item", [{ name: "E2E Khorvaire Wizard", type: "class",
    system: { identifier: "wizard", levels: 9, spellcasting: { progression: "full", ability: "int" } } }]);
  const room = (name, identifier, subtype, order, size, hirelings = 1) => ({ name, type: "facility",
    system: { identifier, type: { value: "special", subtype }, building: { built: true }, size, order,
      hirelings: { value: [], max: hirelings } } });
  await hero.createEmbeddedDocuments("Item", [
    room("E2E Khorvaire Construct Forge", "construct-forge", "", "recruit", "vast", 2),
    room("E2E Khorvaire Vault", "kundarak-vault", "", "trade", "cramped"),
    room("E2E Khorvaire Forge", "artificers-forge", "workshop", "craft", "roomy", 2),
    room("E2E Khorvaire Zone", "manifest-zone", "", "empower", "vast"),
    room("E2E Khorvaire Museum", "museum", "", "research", "roomy"),
    room("E2E Khorvaire Outpost", "dragonmark-outpost", "", "empower", "roomy"),
    { name: "E2E Khorvaire Wand", type: "consumable", system: { type: { value: "wand" },
      rarity: "uncommon", properties: ["mgc"],
      uses: { max: "7", spent: 5, recovery: [{ period: "lr", type: "formula", formula: "2" }] } } },
  ]);
  const id = (name) => hero.items.getName(name).id;
  return { heroId: hero.id, heroUuid: hero.uuid, saved,
    constructForgeId: id("E2E Khorvaire Construct Forge"), vaultId: id("E2E Khorvaire Vault"),
    forgeId: id("E2E Khorvaire Forge"), zoneId: id("E2E Khorvaire Zone"),
    museumId: id("E2E Khorvaire Museum"), outpostId: id("E2E Khorvaire Outpost"),
    wandId: id("E2E Khorvaire Wand") };
`;

/** A room's storage on the bastion actor, made by the GM's client. */
const BOX = `const box = (id) => bastion?.items.find((i) => i.type === "container"
  && i.getFlag("${M}", "facilityUuid") === room(id)?.uuid);`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${cleanScript("E2E Khorvaire")} ${SETTINGS} ${MAKE}`,
  );
  // The bastion actor, the rooms' storage, the Vault's limits at level 9.
  await waitFor(
    gm.page,
    `${HERO} ${BOX} const trade = room(arg.vaultId).system.trade;
    return !!bastion && !!box(arg.vaultId) && !!box(arg.forgeId)
      && trade.stock.max === 2000 && trade.profit === 20;`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
  t = { gm, player, heroId: ctx.heroId, heroUuid: ctx.heroUuid };
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${cleanScript("E2E Khorvaire")} ${RESTORE_SETTINGS}`,
    {
      saved: ctx.saved,
    },
  );
  // Unset when the setup failed before the player joined.
  await (player as Visitor | undefined)?.close();
  await gm.close();
});

interface Row {
  readonly id: string;
  readonly disabled: boolean;
  readonly text: string;
}

/** The Construct Forge's list as a page shows it, then closed unanswered. */
async function constructRows(dialog: Locator): Promise<readonly Row[]> {
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const rows = await dialog.locator("label.checkbox").evaluateAll((labels) =>
    labels.map((label) => {
      const input = label.querySelector("input");
      return {
        id: input?.value ?? "",
        disabled: input?.disabled ?? true,
        text: label.textContent.replace(/\s+/g, " ").trim(),
      };
    }),
  );
  await dialog.locator("[data-action='close']").click();
  await expect(dialog).toHaveCount(0);
  return rows;
}

/**
 * The list the plan gives (4.2): the SRD's four constructs open, the
 * Monster Manual's three only with its module, the book's Titan never.
 */
function expectedRows(mm: boolean): readonly Row[] {
  const needsMm = mm ? "" : " Needs the Monster Manual module";
  const row = (id: string, text: string, disabled = false): Row => ({
    id,
    disabled,
    text,
  });
  return [
    row("mmAnimatedArmor0", "Animated Armor: 14 days, 1,000 gp"),
    row("mmAnimatedBroom0", `Animated Broom: 7 days, 250 gp${needsMm}`, !mm),
    row("mmAnimatedFlying", "Animated Flying Sword: 7 days, 250 gp"),
    row("mmAnimatedRugOfS", "Animated Rug of Smothering: 21 days, 2,000 gp"),
    row("mmHelmedHorror00", `Helmed Horror: 42 days, 5,000 gp${needsMm}`, !mm),
    row("mmScarecrow00000", `Scarecrow: 14 days, 1,000 gp${needsMm}`, !mm),
    row("mmShieldGuardian", "Shield Guardian: 63 days, 25,000 gp"),
    row(
      "efaWarforgedTita",
      "Warforged Titan: 250 days, 200,000 gp Needs Forge of the Artificer",
      true,
    ),
  ];
}

test("the Construct Forge's list works on the player's client: the SRD's constructs open, the others need their module", async () => {
  // Arrange: whether the Monster Manual module is there (not in the test Foundry)
  const mm = await evaluate<boolean>(
    player.page,
    `return game.packs.has("dnd-monster-manual.actors");`,
  );

  // Act: the player's Recruit opens the list; then the GM's
  await useOrder(t, ctx.constructForgeId, "recruit");
  const seen = await constructRows(dialogNamed(player.page, BUILD));
  await evaluate(
    gm.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.constructForgeId);
    f.system.activities.find((a) => a.type === "order" && a.order === "recruit").use();`,
    ctx,
  );
  const gmSeen = await constructRows(dialogNamed(gm.page, BUILD));

  // Assert: the same list on both clients, each with its days and cost
  expect(seen).toEqual(expectedRows(mm));
  expect(gmSeen).toEqual(seen);
  expectNoErrors(t);
});

test("an Animated Flying Sword is built at 250 gp in 7 days, defends the bastion, and is taken off defence", async () => {
  // Act: the player picks it in the list
  await useOrder(t, ctx.constructForgeId, "recruit");
  const dialog = dialogNamed(player.page, BUILD);
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator(`input[value="mmAnimatedFlying"]`).check();
  await dialog.locator("button[data-action='ok']").click();

  // Assert: recorded at the book's price and days, from dnd5e's SRD
  await waitFor(
    gm.page,
    `${HERO} const record = records[arg.constructForgeId];
    const progress = room(arg.constructForgeId).system.progress;
    return progress.order === "recruit" && progress.max === 7 && record?.costGp === 250
      && record.days === 7 && record.recruit?.sourceUuid === arg.sword;`,
    { ...ctx, sword: SWORD },
  );
  const rooms = await openTab(t, player.page, "facilities");
  await expect(rooms).toContainText(
    "Building: Animated Flying Sword, 0 of 7 days.",
  );
  await closeWindows(player.page);

  // Act: the 7 days pass
  await endTurn(t);

  // Assert: the sword in the Forge's one place, the owner's, defending
  await waitFor(
    gm.page,
    `${HERO} const forge = room(arg.constructForgeId);
    const [uuid] = forge.system.defenders.value;
    const sword = uuid ? fromUuidSync(uuid) : null;
    return forge.system.defenders.max === 1 && forge.system.defenders.value.length === 1
      && sword?.name === "Animated Flying Sword" && sword.getFlag("${M}", "role") === "creature"
      && forge.system.progress.order === "";`,
    ctx,
  );
  const staff = await openTab(t, player.page, "staff");
  const shield = staff.locator(
    `[data-ib-defend="${ctx.constructForgeId}:defenders:0"]`,
  );
  await expect(shield).toHaveAttribute("aria-pressed", "true", {
    timeout: 20_000,
  });

  // Act: off defence
  await shield.click();

  // Assert
  await expect(shield).toHaveAttribute("aria-pressed", "false");
  await waitFor(
    gm.page,
    `${HERO} const [uuid] = room(arg.constructForgeId).system.defenders.value;
    return fromUuidSync(uuid)?.getFlag("${M}", "defends") === false;`,
    ctx,
  );
  await closeWindows(player.page);
  expectNoErrors(t);
});

test("the Kundarak Vault buys up to 2,000 gp and sells at +20% at level 9, and 5,000 gp and +50% at level 13", async () => {
  // Arrange: level 9, from the start
  const rooms = await openTab(t, player.page, "facilities");
  await expect(rooms).toContainText(
    "Buys goods up to 2,000 gp; sells at +20% (level 9).",
  );

  // Act: the hero reaches level 13
  await evaluate(
    gm.page,
    `${HERO} await hero.items.getName("E2E Khorvaire Wizard").update({ "system.levels": 13 });`,
    ctx,
  );

  // Assert
  await waitFor(
    gm.page,
    `${HERO} const trade = room(arg.vaultId).system.trade;
    return trade.stock.max === 5000 && trade.profit === 50;`,
    ctx,
  );
  await closeWindows(player.page);
  const again = await openTab(t, player.page, "facilities");
  await expect(again).toContainText(
    "Buys goods up to 5,000 gp; sells at +50% (level 13).",
  );
  await closeWindows(player.page);
  expectNoErrors(t);
});

/** The player's Take on a stored item, on the Storage tab. */
async function take(name: string): Promise<void> {
  const storage = await openTab(t, player.page, "storage");
  await storage.locator(`[aria-label="Take ${name}"]`).click();
}

/** Whether the item is still in the bastion's storage, not the hero's. */
function stillStored(name: string): Promise<boolean> {
  return evaluate<boolean>(
    gm.page,
    `${HERO} return bastion.items.some((i) => i.name === arg.name)
      && !hero.items.some((i) => i.name === arg.name);`,
    { ...ctx, name },
  );
}

/** The Vault shut by an event, or opened again, as the player's page sees. */
async function shutVault(disabled: boolean): Promise<void> {
  await evaluate(
    gm.page,
    `${HERO} await room(arg.vaultId).update({ "system.disabled": arg.disabled });`,
    { ...ctx, disabled },
  );
  await waitFor(
    player.page,
    `return game.actors.get(arg.heroId).items.get(arg.vaultId).system.disabled === arg.disabled;`,
    { ...ctx, disabled },
  );
}

const AWAY = "The owner is away, so goods stay at the bastion.";

test("the Vault's goods can be taken while the owner is away, other rooms' cannot", async () => {
  // Arrange: a gem and a pearl in the Vault, an ingot in the Forge, the owner away
  await evaluate(
    gm.page,
    `${HERO} ${BOX}
    await bastion.createEmbeddedDocuments("Item", [
      { name: "E2E Khorvaire Gem", type: "loot", system: { container: box(arg.vaultId).id } },
      { name: "E2E Khorvaire Ingot", type: "loot", system: { container: box(arg.forgeId).id } },
      { name: "E2E Khorvaire Pearl", type: "loot", system: { container: box(arg.vaultId).id } },
    ]);`,
    ctx,
  );
  await setAway(t, true);

  // Act: the gem, then the ingot
  await take("E2E Khorvaire Gem");
  await waitFor(
    gm.page,
    `${HERO} return hero.items.some((i) => i.name === "E2E Khorvaire Gem")
      && !bastion.items.some((i) => i.name === "E2E Khorvaire Gem");`,
    ctx,
  );
  await take("E2E Khorvaire Ingot");

  // Assert: the ingot stays at the bastion
  await notified(player.page, AWAY);
  expect(await stillStored("E2E Khorvaire Ingot")).toBe(true);
  await closeWindows(player.page);
  expectNoErrors(t);
});

test("a shut Vault's goods stay at the bastion while the owner is away", async () => {
  // Arrange: an event shuts the Vault; earlier notices cleared
  await shutVault(true);
  await evaluate(player.page, `ui.notifications.clear();`);
  await expect(
    player.page.locator("#notifications .notification", { hasText: AWAY }),
  ).toHaveCount(0);

  // Act
  await take("E2E Khorvaire Pearl");

  // Assert
  await notified(player.page, AWAY);
  expect(await stillStored("E2E Khorvaire Pearl")).toBe(true);
  await shutVault(false);
  await setAway(t, false);
  await closeWindows(player.page);
  expectNoErrors(t);
});

test("the Artificer's Forge gives a wand one more charge on a long rest at the bastion, and none on one away", async () => {
  // Act: 5 of 7 charges spent; a long rest at the bastion regains 2, and 1 more
  await longRest(t, true);

  // Assert
  await waitFor(
    gm.page,
    `${HERO} return hero.items.get(arg.wandId).system.uses.spent === 2;`,
    ctx,
  );
  expect(await lastRest(t)).toContain(
    "One more charge: E2E Khorvaire Wand (Artificer's Forge).",
  );

  // Act: 5 spent again; a long rest away
  await evaluate(
    gm.page,
    `${HERO} await hero.items.get(arg.wandId).update({ "system.uses.spent": 5 });`,
    ctx,
  );
  await waitFor(
    player.page,
    `return game.actors.get(arg.heroId).items.get(arg.wandId).system.uses.spent === 5;`,
    ctx,
  );
  await longRest(t, false);

  // Assert: only the wand's own 2
  await waitFor(
    gm.page,
    `${HERO} return hero.items.get(arg.wandId).system.uses.spent === 3;`,
    ctx,
  );
  expectNoErrors(t);
});

test("the Manifest Zone's Empower waits for its plane, then gives the plane's charm, never a second while it is held", async () => {
  // Act: Empower before a plane is chosen
  const early = await issue(t, ctx.zoneId, "empower");

  // Assert: refused
  expect(early).toBe(false);
  await notified(
    player.page,
    "Choose the plane of E2E Khorvaire Zone on the Bastion window's Facilities tab first.",
  );

  // Act: Fernia, then 7 days of rites
  await pickMode(t, ctx.zoneId, "fernia", "The Manifest Zone's plane");
  await waitFor(
    gm.page,
    `${HERO} return room(arg.zoneId).getFlag("${M}", "plane") === "fernia";`,
    ctx,
  );
  await closeWindows(player.page);
  await issueRecorded(t, ctx.zoneId, "empower");
  await endTurn(t);

  // Assert: the charm, wherever the owner is
  await waitFor(
    gm.page,
    `${HERO} return charms() === "manifestFernia"
      && said("gains Manifest Charm (Fernia), wherever they are");`,
    ctx,
  );

  // Act: the rites again
  await issueRecorded(t, ctx.zoneId, "empower");
  await endTurn(t);

  // Assert: no second charm
  await waitFor(
    gm.page,
    `${HERO} return said("still has Manifest Charm (Fernia): no second one while it lasts")
      && charms() === "manifestFernia" && room(arg.zoneId).system.progress.order === "";`,
    ctx,
  );
  expectNoErrors(t);
});

test("the Museum's study of a treasure gives its charm at the next long rest", async () => {
  // Arrange: a Dhakaan treasure
  await pickMode(t, ctx.museumId, "dhakaan", "The Museum's treasures");
  await waitFor(
    gm.page,
    `${HERO} return JSON.stringify(room(arg.museumId).getFlag("${M}", "origins")) === '["dhakaan"]';`,
    ctx,
  );

  // Act: Study, on the Museum's card; 7 days pass
  const rooms = player.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await rooms
    .locator(`[data-ib-room-study="${ctx.museumId}"][data-ib-origin="dhakaan"]`)
    .click();
  await waitFor(
    gm.page,
    `${HERO} const study = bastion.getFlag("${M}", "study");
    return study?.origin === "dhakaan" && study.days === 0
      && said("begins to study the Dhakaan treasure in the E2E Khorvaire Museum");`,
    ctx,
  );
  await closeWindows(player.page);
  await endTurn(t);
  await waitFor(
    gm.page,
    `${HERO} return bastion.getFlag("${M}", "study")?.days === 7
      && said("has studied the Dhakaan treasure for 7 days");`,
    ctx,
  );

  // Act: a long rest at the bastion
  await longRest(t, true);

  // Assert: the charm, Goblin while it is held, the study over
  await waitFor(
    gm.page,
    `${HERO} return charms() === "manifestFernia,museumDhakaan"
      && bastion.getFlag("${M}", "study") === undefined
      && hero.system.traits.languages.value.has("goblin");`,
    ctx,
  );
  expect(await lastRest(t)).toContain("Gained Museum Charm (Dhakaan).");
  expectNoErrors(t);
});

test("no Museum study starts while a Museum charm is held, on the card or asked of the GM's client", async () => {
  // Act: the card while the charm is held, and a Study asked anyway
  const card = await openTab(t, player.page, "facilities");
  const answer = await evaluate<unknown>(
    player.page,
    `return game.users.activeGM.query("${M}.request", { action: "benefitAction",
      payload: { characterUuid: arg.heroUuid, action: "study", facilityId: arg.museumId, origin: "dhakaan" } },
      { timeout: 20000 });`,
    ctx,
  );

  // Assert: no Study button, and the GM's client refuses
  await expect(card).toContainText(
    "You hold a Museum charm: no new study until it is used or ends.",
  );
  await expect(
    card.locator(`[data-ib-room-study="${ctx.museumId}"]`),
  ).toHaveCount(0);
  expect(answer).toEqual({ ok: true, value: "held" });
  await closeWindows(player.page);
  expectNoErrors(t);
});

test("the Dragonmark Outpost's house raises the owner's renown with it, as dnd5e's renown item with Renown on", async () => {
  // Arrange
  await evaluate(
    gm.page,
    `await game.settings.set("dnd5e", "renownScore", true);`,
  );

  // Act
  await pickMode(t, ctx.outpostId, "cannith", "Dragonmarked house");

  // Assert: once, with its card
  await waitFor(
    gm.page,
    `${HERO} const renown = hero.items.filter((i) => i.type === "renown");
    const modifiers = renown[0]?.toObject().system.modifiers;
    return renown.length === 1 && renown[0].name === "+1 House Cannith"
      && JSON.stringify(modifiers) === JSON.stringify([{ faction: "house-cannith", value: 1 }])
      && room(arg.outpostId).getFlag("${M}", "renownGiven") === true
      && said("renown with House Cannith rose by 1 for the Dragonmark Outpost");`,
    ctx,
  );
  await closeWindows(player.page);
  expectNoErrors(t);
});

test("a long rest at the bastion with a Dragonmark feat gives one more level 2 slot; a long rest elsewhere takes it away", async () => {
  // Arrange: a dragonmark; a level 13 wizard has 3 level 2 slots
  await evaluate(
    gm.page,
    `${HERO} await hero.createEmbeddedDocuments("Item", [{ name: "E2E Khorvaire Mark of Making",
      type: "feat", system: { type: { value: "feat", subtype: "dragonmark" } } }]);`,
    ctx,
  );

  // Act
  await longRest(t, true);

  // Assert
  const slot = `const outpost = hero.effects.find((e) =>
    e.getFlag("${M}", "benefit")?.slot === "room.dragonmark-outpost");
    const { value, max } = hero.system.spells.spell2;`;
  await waitFor(
    gm.page,
    `${HERO} ${slot} return !!outpost && max === 4 && value === 4;`,
    ctx,
  );
  expect(await lastRest(t)).toContain(
    "One more level 2 spell slot until your next long rest",
  );

  // Act: a long rest away
  await longRest(t, false, true);

  // Assert
  await waitFor(
    gm.page,
    `${HERO} ${slot} return !outpost && max === 3 && value === 3;`,
    ctx,
  );
  expect(await lastRest(t)).toContain(
    "The Dragonmark Outpost's extra level 2 spell slot ended.",
  );
  expectNoErrors(t);
});

test("House Favor is refused once used, until the owner's renown with the house rises", async () => {
  // Arrange: House Favor at renown 1
  await issueRecorded(t, ctx.outpostId, "empower");
  await endTurn(t);
  await waitFor(
    gm.page,
    `${HERO} return room(arg.outpostId).getFlag("${M}", "favorAt") === 1
      && said("may call in one favor from House Cannith") && said("Used at renown 1.");`,
    ctx,
  );

  // Act: asked again
  const again = await issue(t, ctx.outpostId, "empower");

  // Assert: refused, with the renown it was used at
  expect(again).toBe(false);
  await notified(
    player.page,
    "House Favor was used at renown 1. It can be asked again once your renown with House Cannith rises.",
  );

  // Act: renown 2
  await evaluate(
    gm.page,
    `${HERO} await hero.createEmbeddedDocuments("Item", [{ name: "E2E Khorvaire Deed", type: "renown",
      system: { modifiers: [{ faction: "house-cannith", value: 1 }] } }]);`,
    ctx,
  );
  await waitFor(
    player.page,
    `return game.actors.get(arg.heroId).items.some((i) => i.name === "E2E Khorvaire Deed");`,
    ctx,
  );

  // Assert: issued
  await issueRecorded(t, ctx.outpostId, "empower");
  expectNoErrors(t);
});
