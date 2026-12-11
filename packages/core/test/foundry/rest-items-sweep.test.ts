import { describe, expect, it, vi } from "vitest";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";
import { giveCharm } from "../../src/foundry/rest-items.ts";
import {
  removeIfSpent,
  sweepRestItems,
} from "../../src/foundry/rest-items-sweep.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import { FakeActor, FakeItem, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

/** No chat cards to keep a copy on. */
const NONE = (): readonly ChatMessageDocument[] => [];

type Holder = FakeActor & { readonly created: object[] };

type Data = Record<string, Record<string, Record<string, unknown>>>;

/** The holder's effects as Foundry gives them: each with its flags. */
const effectsOf = (created: object[]) => ({
  *[Symbol.iterator]() {
    for (const data of created as { flags?: Data }[])
      yield {
        getFlag: (scope: string, key: string) => data.flags?.[scope]?.[key],
      };
  },
});

/** A character whose new Active Effects are kept in `created`. */
function holder(world: ReturnType<typeof fakeWorld>): Holder {
  const actor = new FakeActor({ name: "Hero" });
  const created: object[] = [];
  const items = FakeActor.prototype.createEmbeddedDocuments.bind(actor);
  world.actors.push(actor);
  return Object.assign(actor, {
    created,
    effects: effectsOf(created),
    createEmbeddedDocuments: (type: string, data: readonly object[]) => {
      if (type !== "ActiveEffect") return items("Item", data);
      created.push(...data);
      return Promise.resolve([]);
    },
  });
}

async function spent(
  world: ReturnType<typeof fakeWorld>,
  hero: Holder,
  key: "manifestSyrania" | "museumKhyber",
  picks = {},
) {
  const item = await giveCharm(hero, key, "z1", { port: world.port, picks });
  await item?.update({ system: { uses: { spent: 1 } } });
  if (!item) throw new Error("no charm");
  return item;
}

describe("a timed charm's use", () => {
  it("puts its effect on the holder when spent, then the charm goes", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = holder(world);
    const charm = await spent(world, hero, "manifestSyrania");

    // Act
    await removeIfSpent(charm, NONE);

    // Assert
    expect(hero.items.all).toEqual([]);
    expect(hero.created).toEqual([
      expect.objectContaining({
        name: `${M}.rests.charm.manifestSyrania.use`,
        duration: { value: 1, units: "minutes" },
      }),
    ]);
  });

  it("gives its effect from the sweep too, once when both end it", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = holder(world);
    const charm = await spent(world, hero, "museumKhyber");

    // Act
    await Promise.all([
      removeIfSpent(charm, NONE),
      sweepRestItems(world.port, NONE),
    ]);

    // Assert
    expect(hero.items.all).toEqual([]);
    expect(hero.created).toHaveLength(1);
  });

  it("gives its effect once when the charm can't be deleted, however often the sweep runs", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = holder(world);
    const refused = await spent(world, hero, "museumKhyber");
    Object.assign(refused, {
      delete: () => Promise.reject(new Error("refused")),
    });
    const sweep = () => sweepRestItems(world.port, NONE).catch(() => undefined);

    // Act
    await sweep();
    await sweep();
    Object.assign(refused, { delete: undefined });
    await sweep();

    // Assert
    expect(hero.created).toEqual([
      expect.objectContaining({
        flags: { [M]: { charmUse: true, charmFrom: refused.uuid } },
      }),
    ]);
  });

  it("gives nothing for a charm that ran out of days unused", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = holder(world);
    await giveCharm(hero, "museumKhyber", "m1", {
      port: world.port,
      picks: {},
    });
    world.time += 8 * SECONDS_PER_DAY;

    // Act
    await sweepRestItems(world.port, NONE);

    // Assert
    expect(hero.items.all).toEqual([]);
    expect(hero.created).toEqual([]);
  });

  it("copies nothing from the GM's own item, which applies its own way", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = holder(world);
    const picked = new FakeItem({
      type: "feat",
      name: "Book's Syrania",
      system: { uses: { max: "1", spent: 0 } },
      effects: [{ _id: "fly1", name: "Fly Speed", transfer: false }],
    });
    world.documents.set(picked.uuid, picked);
    const charm = await spent(world, hero, "manifestSyrania", {
      manifestSyrania: picked.uuid,
    });

    // Act
    await removeIfSpent(charm, NONE);

    // Assert
    expect(hero.items.all).toEqual([]);
    expect(hero.created).toEqual([]);
  });
});

/** A dnd5e card naming an item, as dnd5e's usage messages do, its updates kept. */
function card(itemUuid: string, flags: Record<string, unknown> = {}) {
  const updates: object[] = [];
  const message = {
    id: `card-${itemUuid}`,
    type: "usage",
    system: { item: { uuid: itemUuid } },
    flags,
    updates,
    getFlag: (scope: string, key: string) =>
      key
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown> | undefined)?.[part],
          flags[scope],
        ),
    update: (changes: object) => {
      updates.push(changes);
      return Promise.resolve(message);
    },
  };
  return message;
}

const cardsOf =
  (...cards: ReturnType<typeof card>[]) =>
  () =>
    cards as unknown as readonly ChatMessageDocument[];

describe("a spent charm's chat cards", () => {
  it("keep a copy of the charm, as dnd5e keeps one of an item it destroys", async () => {
    // Arrange: a spent Heroism, its use's card, and another item's card
    const world = fakeWorld();
    const hero = holder(world);
    const charm = await giveCharm(hero, "heroism", null, {
      port: world.port,
      picks: {},
    });
    await charm?.update({ system: { uses: { spent: 1 } } });
    if (!charm) throw new Error("no charm");
    const data = charm.toObject();
    const use = card(charm.uuid);
    const other = card(`${hero.uuid}.Item.other`);

    // Act
    await removeIfSpent(charm, cardsOf(use, other));

    // Assert: the copy on its card, read by dnd5e when the item is gone
    expect(hero.items.all).toEqual([]);
    expect(use.updates).toEqual([{ "flags.dnd5e.item.data": data }]);
    expect(other.updates).toEqual([]);
  });

  it("keep a copy of the spell dnd5e cached for a cast, which goes with the charm", async () => {
    // Arrange: a spent cast charm and dnd5e's cached Healing Word
    const world = fakeWorld();
    const hero = holder(world);
    const charm = await giveCharm(hero, "sanctuary", "s1", {
      port: world.port,
      picks: {},
    });
    await charm?.update({ system: { uses: { spent: 1 } } });
    if (!charm) throw new Error("no charm");
    const spell = hero.addItem({
      type: "spell",
      name: "Healing Word",
      flags: { dnd5e: { cachedFor: `.Item.${charm.id}.Activity.a1` } },
    });
    const unrelated = hero.addItem({
      type: "spell",
      name: "Shield",
      flags: { dnd5e: { cachedFor: ".Item.elsewhere.Activity.a1" } },
    });
    const spellCard = card(spell.uuid);
    const shieldCard = card(unrelated.uuid);

    // Act
    await removeIfSpent(charm, cardsOf(spellCard, shieldCard));

    // Assert
    expect(spellCard.updates).toEqual([
      { "flags.dnd5e.item.data": spell.toObject() },
    ]);
    expect(shieldCard.updates).toEqual([]);
  });

  it("never stop the charm from ending when one card can't be updated", async () => {
    // Arrange: a spent timed charm; its first card was deleted elsewhere
    const world = fakeWorld();
    const hero = holder(world);
    const charm = await spent(world, hero, "manifestSyrania", {});
    const gone = card(charm.uuid);
    const broken = Object.assign(gone, {
      update: () => Promise.reject(new Error("no such message")),
    });
    const fresh = card(charm.uuid);
    const errors: unknown[][] = [];
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation((...args: unknown[]) => errors.push(args));

    // Act
    try {
      await removeIfSpent(charm, cardsOf(broken, fresh));
    } finally {
      logged.mockRestore();
    }

    // Assert: the other card kept, the effect given, the charm gone, logged
    expect(fresh.updates).toHaveLength(1);
    expect(hero.created).toHaveLength(1);
    expect(hero.items.all).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  it("leave a card alone that already keeps a copy, and are kept by the sweep too", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = holder(world);
    const charm = await giveCharm(hero, "vitality", null, {
      port: world.port,
      picks: {},
    });
    await charm?.update({ system: { uses: { spent: 1 } } });
    if (!charm) throw new Error("no charm");
    const kept = card(charm.uuid, {
      dnd5e: { item: { data: { name: "Old" } } },
    });
    const fresh = card(charm.uuid);

    // Act
    await sweepRestItems(world.port, cardsOf(kept, fresh));

    // Assert
    expect(hero.items.all).toEqual([]);
    expect(kept.updates).toEqual([]);
    expect(fresh.updates).toHaveLength(1);
  });
});
