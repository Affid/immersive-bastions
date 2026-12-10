// The setting books' rooms, part 3 (docs/PLAN.md 8.13), end
// to end with a GM and a player in two browsers, the rooms made by hand
// with the book's identifiers: the Inquisitive Agency asks whom to watch
// and its report becomes a hidden page and a request for the GM; the
// Museum's research asks a topic, answered as by Legend Lore; a
// Lyrandar Helm's Travel asks its destination, refuses the Agency while
// it runs, and brings one Bastion Event at the turn's end; after the
// move the Agency's next Research only settles it; a bastion with a helm
// has no walls in an attack; a Kundarak Vault added with its order set is
// created idle. "Confirm event effects" is off, the event table cleared,
// no event at a quiet turn's end, the dice fixed; everything is named
// "E2E Travel" and deleted afterwards; the settings are put back.
import { expect, test } from "@playwright/test";
import {
  ATTACK,
  closeWindows,
  cleanScript,
  D6_SIX,
  dialogNamed,
  endTurn,
  evaluate,
  expectNoErrors,
  fixDice,
  HERO,
  issue,
  issueRecorded,
  M,
  notified,
  openTab,
  RESTORE_SETTINGS,
  SETTINGS,
  useOrder,
  waitFor,
  type Table,
} from "./khorvaire-kit.ts";
import { joinWorld, type Visitor } from "./world.ts";

interface Ctx {
  heroId: string;
  heroUuid: string;
  agencyId: string;
  museumId: string;
  helmId: string;
  saved: Record<string, unknown>;
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;
let t: Table;

/** The player's hero, level 13, with the Agency, a Museum and a helm. */
const MAKE = `
  const playerId = game.users.getName("Player1").id;
  const hero = await Actor.create({ name: "E2E Travel Hero", type: "character",
    ownership: { default: 0, [playerId]: 3 } });
  await hero.createEmbeddedDocuments("Item", [{ name: "E2E Travel Fighter", type: "class", system: { levels: 13 } }]);
  const room = (name, identifier, order, size) => ({ name, type: "facility", system: { identifier,
    type: { value: "special", subtype: "" }, building: { built: true }, size, order,
    hirelings: { value: [], max: 1 } } });
  await hero.createEmbeddedDocuments("Item", [
    room("E2E Travel Agency", "inquisitive-agency", "research", "roomy"),
    room("E2E Travel Museum", "museum", "research", "roomy"),
    room("E2E Travel Helm", "lyrandar-helm", "empower", "cramped"),
  ]);
  const id = (name) => hero.items.getName(name).id;
  return { heroId: hero.id, heroUuid: hero.uuid, saved, agencyId: id("E2E Travel Agency"),
    museumId: id("E2E Travel Museum"), helmId: id("E2E Travel Helm") };
`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${cleanScript("E2E Travel")} ${SETTINGS} ${MAKE}`,
  );
  await waitFor(gm.page, `${HERO} return !!bastion;`, ctx);
  player = await joinWorld(browser, "Player1");
  t = { gm, player, heroId: ctx.heroId, heroUuid: ctx.heroUuid };
});

test.afterAll(async () => {
  await evaluate(gm.page, `${cleanScript("E2E Travel")} ${RESTORE_SETTINGS}`, {
    saved: ctx.saved,
  });
  // Unset when the setup failed before the player joined.
  await (player as Visitor | undefined)?.close();
  await gm.close();
});

/** Answers the question that opened on the player's page, in one field. */
async function answer(title: string, field: string, text: string) {
  const dialog = dialogNamed(player.page, title);
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator(`input[name='${field}']`).fill(text);
  await dialog.locator("button[data-action='ok']").click();
}

/** The waiting request of this kind: its topic and its page's text and access. */
const REQUEST = `
  const request = requests.find((r) => r.kind === arg.kind);
  const page = request?.pageUuid ? await fromUuid(request.pageUuid) : null;
  const card = cards.find((m) => m.getFlag("${M}", "requestId") === request?.id);
  const hidden = page?.ownership.default === 0
    && page.parent.id === bastion.getFlag("${M}", "loreJournal");
  const text = page?.text.content ?? "";
`;

test("the Inquisitive Agency asks whom to watch; the report is a hidden page and a request for the GM", async () => {
  // Act: the player's Research, as from the sheet
  await useOrder(t, ctx.agencyId, "research");
  await answer(
    "Watch someone from E2E Travel Agency",
    "person",
    "The Masked Courier",
  );

  // Assert: recorded with the person, on the room's card
  await waitFor(
    gm.page,
    `${HERO} const note = records[arg.agencyId]?.note;
    return note?.kind === "watch" && note.person === "The Masked Courier";`,
    ctx,
  );
  const rooms = await openTab(t, player.page, "facilities");
  await expect(rooms).toContainText("Watching: The Masked Courier");
  await closeWindows(player.page);

  // Act: the 7 days pass
  await endTurn(t);

  // Assert: the page says whom and what the agents look for; the GM's card
  await waitFor(
    gm.page,
    `${HERO} ${REQUEST}
    return hidden && text.includes("The Masked Courier") && text.includes("whom they met")
      && !!document.querySelector(\`#chat [data-message-id="\${card?.id}"] [data-ib-research="answered"]\`);`,
    { ...ctx, kind: "watch" },
  );
  await waitFor(
    player.page,
    `${HERO} ${REQUEST} return !!page && !page.testUserPermission(game.user, "OBSERVER");`,
    { ...ctx, kind: "watch" },
  );
  expectNoErrors(t);
});

test("the Museum's research asks a topic of ancient history, for the GM to answer as by Legend Lore", async () => {
  // Act
  await useOrder(t, ctx.museumId, "research");
  await answer("Research at E2E Travel Museum", "topic", "The fall of Dhakaan");
  await waitFor(
    gm.page,
    `${HERO} return records[arg.museumId]?.note?.topic === "The fall of Dhakaan";`,
    ctx,
  );
  await endTurn(t);

  // Assert
  await waitFor(
    gm.page,
    `${HERO} ${REQUEST}
    return hidden && request.topic === "The fall of Dhakaan"
      && text.includes("What a Legend Lore spell would reveal.");`,
    { ...ctx, kind: "lore" },
  );
  expectNoErrors(t);
});

test("a helm's Travel asks its destination, stops the Agency while it runs, and brings one Bastion Event at the turn's end", async () => {
  // Act: Travel to Sharn
  await useOrder(t, ctx.helmId, "empower");
  await answer("Travel with E2E Travel Helm", "destination", "Sharn");

  // Assert: recorded, the turn marked, on the cards and the Overview
  await waitFor(
    gm.page,
    `${HERO} const note = records[arg.helmId]?.note;
    return note?.kind === "travel" && note.destination === "Sharn"
      && bastion.getFlag("${M}", "turnRecord")?.travel === true;`,
    ctx,
  );
  const rooms = await openTab(t, player.page, "facilities");
  await expect(rooms).toContainText("Travelling to: Sharn");
  await expect(rooms).toContainText("The bastion is travelling: ");
  const overview = await openTab(t, player.page, "overview");
  await expect(overview).toContainText("The bastion is travelling to Sharn.");
  await closeWindows(player.page);

  // Act: the Agency's Research while travelling
  const refused = await issue(t, ctx.agencyId, "research");

  // Assert
  expect(refused).toBe(false);
  await notified(
    player.page,
    "E2E Travel Agency can't take this order while the bastion travels.",
  );

  // Act: the turn ends, its d100 a 1
  const before = await evaluate<number>(
    gm.page,
    `${HERO} return events.length;`,
    ctx,
  );
  await endTurn(t);

  // Assert: one event, the arrival, the Agency to settle
  const settled = `${HERO}
    return events.length === arg.before + 1 && events.at(-1).getFlag("${M}", "event") === "all-is-well"
      && said("The Travel order of E2E Travel Helm is done: the bastion travelled toward Sharn.")
      && said("must settle") && room(arg.agencyId).getFlag("${M}", "unsettled") === true;`;
  await waitFor(gm.page, settled, { ...ctx, before });
  await gm.page.waitForTimeout(2_000);
  expect(await evaluate<boolean>(gm.page, settled, { ...ctx, before })).toBe(
    true,
  );
  expectNoErrors(t);
});

test("after the move, the Agency's next Research builds its network and gives no report", async () => {
  // Arrange
  const watches = await evaluate<number>(
    gm.page,
    `${HERO} return requests.filter((r) => r.kind === "watch").length;`,
    ctx,
  );

  // Act
  await issueRecorded(t, ctx.agencyId, "research");
  await waitFor(
    gm.page,
    `${HERO} return records[arg.agencyId]?.settling === true;`,
    ctx,
  );
  const rooms = await openTab(t, player.page, "facilities");
  await expect(rooms).toContainText(
    "Building a new network after the move: no report this time.",
  );
  await closeWindows(player.page);
  await endTurn(t);

  // Assert: settled, and nothing new for the GM
  await waitFor(
    gm.page,
    `${HERO}
    return said("have built a new network around the bastion: no report this time")
      && room(arg.agencyId).getFlag("${M}", "unsettled") === undefined
      && requests.filter((r) => r.kind === "watch").length === arg.watches;`,
    { ...ctx, watches },
  );
  expectNoErrors(t);
});

test("a bastion with a helm has no walls: an attack rolls all six dice though the GM marked it walled", async () => {
  // Arrange: walled, as the GM's Overview box sets it
  await evaluate(
    gm.page,
    `${HERO} const state = game.settings.get("${M}", "bastionState") ?? {};
    await game.settings.set("${M}", "bastionState",
      { ...state, [bastion.id]: { ...(state[bastion.id] ?? {}), walled: true } });`,
    ctx,
  );
  const overview = await openTab(t, gm.page, "overview");
  await expect(overview).toContainText(
    "Walls: none. A bastion that travels can't have defensive walls, so attacks ignore them.",
  );
  await closeWindows(gm.page);
  await fixDice(t, [ATTACK, ...Array<number>(6).fill(D6_SIX)]);

  // Act
  const kind = await evaluate<string>(
    gm.page,
    `return game.modules.get("${M}").api.bastion.rollEvent(arg.heroUuid);`,
    ctx,
  );

  // Assert
  expect(kind).toBe("attack");
  await waitFor(
    gm.page,
    `${HERO} const attack = events.filter((m) => m.getFlag("${M}", "event") === "attack").at(-1);
    return game.settings.get("${M}", "bastionState")[bastion.id].walled === true
      && !!attack?.content.includes("Rolled 6d6: 6, 6, 6, 6, 6, 6.");`,
    ctx,
  );
  expectNoErrors(t);
});

test("a Kundarak Vault added with its order already set is created idle, and nobody's order runs", async () => {
  // Act: the player adds one, as the book's item comes, at 0 of 7
  const vaultId = await evaluate<string>(
    player.page,
    `const [vault] = await game.actors.get(arg.heroId).createEmbeddedDocuments("Item", [{
      name: "E2E Travel Vault", type: "facility", system: { identifier: "kundarak-vault",
        type: { value: "special", subtype: "" }, building: { built: true }, size: "cramped",
        order: "trade", progress: { value: 0, max: 7, order: "trade" },
        trade: { stock: { value: 0, max: 2000 }, profit: 20 } } }]);
    return vault.id;`,
    ctx,
  );
  const idle = `${HERO} const progress = room(arg.vaultId)?.system.progress;
    return !!progress && progress.order === "" && !progress.max && !records[arg.vaultId]
      && !bastion.getFlag("${M}", "orderHolds")?.[arg.vaultId];`;

  // Assert: idle on the GM's client, and still after a turn
  await waitFor(gm.page, idle, { ...ctx, vaultId });
  await endTurn(t);
  expect(await evaluate<boolean>(gm.page, idle, { ...ctx, vaultId })).toBe(
    true,
  );
  expectNoErrors(t);
});
