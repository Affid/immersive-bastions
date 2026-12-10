import { describe, expect, it } from "vitest";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";
import { giveCharm } from "../../src/foundry/rest-items.ts";
import {
  removeIfSpent,
  sweepRestItems,
} from "../../src/foundry/rest-items-sweep.ts";
import { FakeActor, FakeItem, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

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
    await removeIfSpent(charm);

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
    await Promise.all([removeIfSpent(charm), sweepRestItems(world.port)]);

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
    const sweep = () => sweepRestItems(world.port).catch(() => undefined);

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
    await sweepRestItems(world.port);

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
    await removeIfSpent(charm);

    // Assert
    expect(hero.items.all).toEqual([]);
    expect(hero.created).toEqual([]);
  });
});
