// The Observatory's Heroism and Vitality charms (docs/PLAN.md 8.6, M6
// part 3) once spent, end to end with a GM and a player: the active GM's
// client removes a spent charm, and dnd5e keeps no copy of an item it
// didn't delete itself, so the use's chat card, drawn again (a reload, a
// client joining later), must still find the charm to offer its healing
// and its effect. The charm comes as the player picks it on the
// Observatory's card after an odd die; everything is named
// "E2E Charm Cards" and deleted afterwards.
import { expect, test } from "@playwright/test";
import {
  cleanScript,
  dialogNamed,
  endTurn,
  evaluate,
  expectNoErrors,
  HERO,
  issueRecorded,
  M,
  waitFor,
  type Table,
} from "./khorvaire-kit.ts";
import { joinWorld, type Visitor } from "./world.ts";

interface Ctx {
  heroId: string;
  heroUuid: string;
  observatoryId: string;
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;
let t: Table;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${cleanScript("E2E Charm Cards")}
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: "E2E Charm Cards Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { attributes: { hp: { value: 20, max: 20 } } } });
    await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Charm Cards Fighter", type: "class", system: { levels: 13 } },
      { name: "E2E Charm Cards Observatory", type: "facility", system: {
        type: { value: "special", subtype: "observatory" }, building: { built: true }, size: "roomy",
        order: "empower", hirelings: { value: [], max: 1 } } },
    ]);
    return { heroId: hero.id, heroUuid: hero.uuid,
      observatoryId: hero.items.getName("E2E Charm Cards Observatory").id };`,
  );
  await waitFor(gm.page, `${HERO} return !!bastion;`, ctx);
  player = await joinWorld(browser, "Player1");
  t = { gm, player, heroId: ctx.heroId, heroUuid: ctx.heroUuid };
});

test.afterAll(async () => {
  await evaluate(gm.page, cleanScript("E2E Charm Cards"));
  // Unset when the setup failed before the player joined.
  await (player as Visitor | undefined)?.close();
  await gm.close();
});

/**
 * The Observatory's Empower ends on an odd die; the player picks this
 * charm for the hero on its card; then spends it as from the sheet. The
 * use's card, once the GM's client has removed the spent charm.
 */
async function spentCharm(key: "heroism" | "vitality"): Promise<string> {
  await issueRecorded(t, ctx.observatoryId, "empower");
  await endTurn(t);
  await waitFor(
    player.page,
    `${HERO} const last = cards.filter((m) => m.getFlag("${M}", "giftId")).at(-1);
    const button = document.querySelector(\`#chat [data-message-id="\${last?.id}"] [data-ib-rest-choice]\`);
    button?.click();
    return !!button;`,
    ctx,
  );
  const dialog = dialogNamed(player.page, "a charm from the stars");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator(`input[value="${key}"]`).check();
  await dialog.locator("select[name='target']").selectOption(ctx.heroUuid);
  await dialog.locator("button[data-action='ok']").click();
  await waitFor(player.page, `${HERO} return charms() === arg.key;`, {
    ...ctx,
    key,
  });
  const cardId = await evaluate<string>(
    player.page,
    `${HERO} const charm = hero.items.find((i) => i.getFlag("${M}", "restItem")?.key === arg.key);
    const before = game.messages.size;
    await charm.system.activities.contents[0].use({}, { configure: false }, {});
    return game.messages.contents.slice(before).find((m) => m.type === "usage")?.id ?? "";`,
    { ...ctx, key },
  );
  await waitFor(gm.page, `${HERO} return charms() === "";`, ctx);
  return cardId;
}

/**
 * The use's card drawn again on the GM's page from what the message
 * holds: its buttons, and the effects its tray offers once loaded.
 */
const REDRAWN = `
  const message = game.messages.get(arg.cardId);
  await ui.chat.updateMessage(message);
  const root = document.querySelector(\`#chat [data-message-id="\${arg.cardId}"]\`);
  const tray = root?.querySelector("effect-application");
  const actions = [...(root?.querySelectorAll("button[data-action]") ?? [])].map((b) => b.dataset.action);
  const effects = (tray?.effects ?? []).map((e) => e.name);
`;

/** Applies the tray's effect to the hero, as Apply does for a selected token. */
const APPLY = `
  const hero = game.actors.get(arg.heroId);
  const tray = document.querySelector(\`#chat [data-message-id="\${arg.cardId}"] effect-application\`);
  await tray._applyEffectToActor(tray.effects[0], hero);
  return hero.effects.map((e) => e.name);
`;

test("a spent Heroism charm's card still heals 10 temporary hit points and applies Blessed", async () => {
  // Arrange
  const cardId = await spentCharm("heroism");

  // Act: the card drawn again
  await waitFor(
    gm.page,
    `${REDRAWN} return actions.includes("rollHealing") && effects.join() === "Blessed";`,
    { ...ctx, cardId },
  );
  const applied = await evaluate<string[]>(gm.page, APPLY, { ...ctx, cardId });
  // The chat log may be scrolled away from the card: its button clicked as is.
  await evaluate(
    gm.page,
    `document.querySelector(\`#chat [data-message-id="\${arg}"] [data-action="rollHealing"]\`).click();`,
    cardId,
  );
  const roll = dialogNamed(gm.page, "Healing Roll");
  await expect(roll).toBeVisible({ timeout: 15_000 });
  await roll.getByRole("button", { name: "Roll", exact: true }).click();

  // Assert: Blessed on the hero, and the healing roll's 10
  expect(applied).toContain("Blessed");
  await waitFor(
    gm.page,
    `const last = game.messages.contents.at(-1);
    return last.id !== arg.cardId && last.rolls[0]?.total === 10;`,
    { ...ctx, cardId },
  );
  expectNoErrors(t);
});

test("a spent Vitality charm's card still applies Full of Vitality", async () => {
  // Arrange
  const cardId = await spentCharm("vitality");

  // Act
  await waitFor(
    gm.page,
    `${REDRAWN} return effects.join() === "Full of Vitality";`,
    { ...ctx, cardId },
  );
  const applied = await evaluate<string[]>(gm.page, APPLY, { ...ctx, cardId });

  // Assert
  expect(applied).toContain("Full of Vitality");
  expectNoErrors(t);
});
