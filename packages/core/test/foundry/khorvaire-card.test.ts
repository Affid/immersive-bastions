import { describe, expect, it } from "vitest";
import {
  CONSTRUCT_FORGE,
  DRAGONMARK_OUTPOST,
  INQUISITIVE_AGENCY,
  KUNDARAK_VAULT,
  LYRANDAR_HELM,
  MANIFEST_ZONE,
} from "../../src/domain/khorvaire-rooms.ts";
import { recordFor } from "../../src/domain/order-record.ts";
import {
  modeLines,
  offDefence,
  stateLines,
  travelDestination,
  vaultTrade,
} from "../../src/foundry/khorvaire-card.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  ensureStorage,
  fakeWorld,
  stubNumberFormat,
  type FakeActor,
  type FakeItem,
} from "../fakes.ts";

const M = "immersive-bastions";
const S = `${M}.bastion.rooms.state`;

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

const RUNNING = (order: string, value = 2, max = 7) => ({
  value,
  max,
  order,
  paid: false,
});

async function setup(level = 9) {
  const world = fakeWorld();
  const character = await world.port.createActor({
    name: "Arin",
    type: "character",
    ownership: { default: 0, player1: 3 },
    system: { details: { level } },
  });
  world.documents.set(character.uuid, character);
  const hero = character as unknown as FakeActor;
  const bastion = await ensureStorage(world, hero);
  return { world, character: hero, bastion };
}

/** A book room made by hand, as the book's item would be. */
function room(character: FakeActor, kind: string, system: object = {}) {
  return character.addItem({
    name: kind,
    type: "facility",
    system: {
      type: { value: "special", subtype: "" },
      identifier: kind,
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null, quantity: 1 },
      disabled: false,
      ...system,
    },
  });
}

const real = (item: FakeItem) => item as unknown as FacilityItem;

/** The GM's record of a room's order, with a note or a recruit. */
async function record(
  bastion: FakeActor,
  facility: FakeItem,
  order: string,
  extra: { note?: object; recruit?: object; settling?: true } = {},
) {
  const entry = recordFor(
    {
      order,
      days: 7,
      craftItem: null,
      quantity: 1,
      buildingSize: null,
      size: "roomy",
      special: true,
      trade: null,
    },
    {
      entryId: null,
      costGp: 0,
      recruit: (extra.recruit ?? null) as never,
      note: (extra.note ?? null) as never,
      issuedAt: 1,
      by: "player1",
      ...(extra.settling ? { settling: true } : {}),
    },
  );
  await bastion.setFlag(M, `orderRecords.${facility.id}`, entry);
}

function holdCharm(actor: FakeActor, key: string, expiresAt: number | null) {
  return actor.addItem({
    name: `Charm ${key}`,
    type: "feat",
    flags: {
      [M]: { restItem: { kind: "charm", key, facilityId: null, expiresAt } },
    },
  });
}

describe("the Agency's and the Zone's lines while the bastion travels", () => {
  it("says an idle Agency's Research waits until the bastion arrives", async () => {
    // Arrange
    const { character, bastion } = await setup();
    room(character, LYRANDAR_HELM, { progress: RUNNING("empower") });
    const agency = room(character, INQUISITIVE_AGENCY);

    // Act
    const lines = stateLines(real(agency), character, bastion, l);

    // Assert
    expect(lines).toEqual([
      {
        text: `${S}.travelling{"order":"DND5E.FACILITY.Orders.research.inf"}`,
        box: true,
      },
    ]);
  });

  it("says the same of an idle Zone's Empower, but nothing of one still running", async () => {
    // Arrange
    const { character, bastion } = await setup();
    room(character, LYRANDAR_HELM, { progress: RUNNING("empower") });
    const idle = room(character, MANIFEST_ZONE);
    const busy = room(character, MANIFEST_ZONE, {
      progress: RUNNING("empower"),
    });

    // Act
    const idleLines = stateLines(real(idle), character, bastion, l);
    const busyLines = stateLines(real(busy), character, bastion, l);

    // Assert
    expect(idleLines[0]?.text).toContain("DND5E.FACILITY.Orders.empower.inf");
    expect(busyLines).toEqual([]);
  });

  it("says nothing while no helm travels", async () => {
    const { character, bastion } = await setup();
    room(character, LYRANDAR_HELM);
    const agency = room(character, INQUISITIVE_AGENCY);

    expect(stateLines(real(agency), character, bastion, l)).toEqual([]);
  });
});

describe("the Agency's and the Zone's lines after a move", () => {
  it("says an idle Agency builds a new network and an idle Zone relinks", async () => {
    // Arrange
    const { character, bastion } = await setup();
    const agency = room(character, INQUISITIVE_AGENCY);
    const zone = room(character, MANIFEST_ZONE);
    await agency.setFlag(M, "unsettled", true);
    await zone.setFlag(M, "unsettled", true);

    // Act
    const agencyLines = stateLines(real(agency), character, bastion, l);
    const zoneLines = stateLines(real(zone), character, bastion, l);

    // Assert
    expect(agencyLines).toEqual([{ text: `${S}.network`, box: true }]);
    expect(zoneLines).toEqual([{ text: `${S}.relink`, box: true }]);
  });

  it("says what a settling order does while it runs, and nothing for an older one", async () => {
    // Arrange
    const { character, bastion } = await setup();
    const settling = room(character, INQUISITIVE_AGENCY, {
      progress: RUNNING("research"),
    });
    const older = room(character, INQUISITIVE_AGENCY, {
      progress: RUNNING("research"),
    });
    const zone = room(character, MANIFEST_ZONE, {
      progress: RUNNING("empower"),
    });
    for (const facility of [settling, older, zone])
      await facility.setFlag(M, "unsettled", true);
    await record(bastion, settling, "research", { settling: true });
    await record(bastion, older, "research", {
      note: { kind: "watch", person: "Orlen" },
    });
    await record(bastion, zone, "empower", { settling: true });

    // Act
    const lines = [settling, older, zone].map((f) =>
      stateLines(real(f), character, bastion, l),
    );

    // Assert
    expect(lines).toEqual([
      [{ text: `${S}.networkBuilding`, box: true }],
      [],
      [{ text: `${S}.relinking`, box: true }],
    ]);
  });

  it("puts the travelling line before the settling one", async () => {
    const { character, bastion } = await setup();
    room(character, LYRANDAR_HELM, { progress: RUNNING("empower") });
    const agency = room(character, INQUISITIVE_AGENCY);
    await agency.setFlag(M, "unsettled", true);

    const lines = stateLines(real(agency), character, bastion, l);

    expect(lines).toHaveLength(1);
    expect(lines[0]?.text).toContain(`${S}.travelling`);
  });
});

describe("the Construct Forge's construct being built", () => {
  it("names the construct and its days", async () => {
    // Arrange
    const { character, bastion } = await setup();
    const forge = room(character, CONSTRUCT_FORGE, {
      progress: RUNNING("recruit", 12, 63),
    });
    await record(bastion, forge, "recruit", {
      recruit: {
        kind: "creature",
        sourceUuid: "Compendium.dnd5e.actors24.Actor.mmShieldGuardian",
        name: "Shield Guardian",
        size: "lg",
        cr: 7,
      },
    });

    // Act
    const lines = stateLines(real(forge), character, bastion, l);

    // Assert
    expect(lines).toEqual([
      {
        text: `${S}.building{"construct":"${M}.constructs.name.shieldGuardian","done":"12","max":"63"}`,
      },
    ]);
  });

  it("falls back to the recorded name, and says nothing without a record", async () => {
    // Arrange
    const { character, bastion } = await setup();
    const forge = room(character, CONSTRUCT_FORGE, {
      progress: RUNNING("recruit", 1, 14),
    });
    const bare = room(character, CONSTRUCT_FORGE, {
      progress: RUNNING("recruit", 1, 14),
    });
    await record(bastion, forge, "recruit", {
      recruit: {
        kind: "creature",
        sourceUuid: "Compendium.world.golems.Actor.otherGolem000001",
        name: "Clay Golem",
        size: "lg",
        cr: 9,
      },
    });

    // Act
    const named = stateLines(real(forge), character, bastion, l);
    const unnamed = stateLines(real(bare), character, bastion, l);

    // Assert
    expect(named[0]?.text).toContain('"construct":"Clay Golem"');
    expect(unnamed).toEqual([]);
  });
});

describe("the Manifest Zone's held charm", () => {
  it("says the owner holds the charm of the Zone's plane, by its item's name", async () => {
    // Arrange
    const { world, character } = await setup();
    const zone = room(character, MANIFEST_ZONE);
    await zone.setFlag(M, "plane", "fernia");
    holdCharm(character, "manifestFernia", null);

    // Act
    const lines = modeLines(real(zone), character, { port: world.port }, l);

    // Assert
    expect(lines).toEqual([
      { text: `${S}.held{"charm":"Charm manifestFernia"}`, box: true },
    ]);
  });

  it("says nothing for another plane's charm, an expired one, or no plane", async () => {
    // Arrange
    const { world, character } = await setup();
    const zone = room(character, MANIFEST_ZONE);
    const unset = room(character, MANIFEST_ZONE);
    await zone.setFlag(M, "plane", "fernia");
    holdCharm(character, "manifestRisia", null);
    holdCharm(character, "manifestFernia", world.time - 1);
    const deps = { port: world.port };

    // Act
    const lines = [zone, unset].map((f) =>
      modeLines(real(f), character, deps, l),
    );

    // Assert
    expect(lines).toEqual([[], []]);
  });
});

describe("the Dragonmark Outpost's used favor", () => {
  /** An Outpost of House Cannith whose favor was used at renown 12. */
  async function outpost(renown: number) {
    const ctx = await setup();
    const facility = room(ctx.character, DRAGONMARK_OUTPOST);
    await facility.setFlag(M, "house", "cannith");
    await facility.setFlag(M, "favorAt", 12);
    ctx.character.addItem({
      name: "Renown",
      type: "renown",
      system: { modifiers: [{ faction: "house-cannith", value: renown }] },
    });
    return { ...ctx, facility };
  }

  it("says House Favor waits for more renown, with dnd5e's Renown on", async () => {
    // Arrange
    const ctx = await outpost(12);
    const deps = { port: ctx.world.port, renownOn: () => true };

    // Act
    const lines = modeLines(real(ctx.facility), ctx.character, deps, l);

    // Assert
    expect(lines).toEqual([
      {
        text: `${M}.dragonmark.favorUsed{"renown":"12","house":"${M}.dragonmark.house.cannith"}`,
        box: true,
      },
    ]);
  });

  it("says nothing once renown rose, or with Renown off", async () => {
    // Arrange
    const rose = await outpost(13);
    const off = await outpost(12);

    // Act
    const roseLines = modeLines(
      real(rose.facility),
      rose.character,
      { port: rose.world.port, renownOn: () => true },
      l,
    );
    const offLines = modeLines(
      real(off.facility),
      off.character,
      { port: off.world.port, renownOn: () => false },
      l,
    );

    // Assert
    expect(roseLines).toEqual([]);
    expect(offLines).toEqual([]);
  });
});

describe("the Kundarak Vault's limits", () => {
  const trade = (value: number) => ({
    trade: { stock: { value, max: 5000 }, profit: 50 },
  });

  it("says its limits at the owner's level instead of the goods line", async () => {
    // Arrange
    stubNumberFormat();
    const { character } = await setup(13);
    const vault = room(character, KUNDARAK_VAULT, trade(0));

    // Act
    const lines = vaultTrade(real(vault), l);

    // Assert
    expect(lines).toEqual([
      `${S}.vaultLimits{"max":"5,000","profit":"50","level":"13"}`,
    ]);
  });

  it("says what it holds, and keeps a running Trade's line", async () => {
    // Arrange
    stubNumberFormat();
    const { character } = await setup(13);
    const vault = room(character, KUNDARAK_VAULT, {
      ...trade(1200),
      progress: RUNNING("trade"),
    });
    (vault.system as { trade: Record<string, unknown> }).trade.pending = {
      operation: "buy",
      value: 300,
    };

    // Act
    const lines = vaultTrade(real(vault), l);

    // Assert
    expect(lines).toEqual([
      `${S}.vaultHolds{"value":"1,200"}`,
      `${S}.vaultLimits{"max":"5,000","profit":"50","level":"13"}`,
      `${M}.trade.buying{"value":"300"}`,
    ]);
  });

  it("leaves other rooms and a Vault with no limit to the usual lines", async () => {
    const { character } = await setup(13);
    const storehouse = room(character, "storehouse", trade(0));
    const bare = room(character, KUNDARAK_VAULT, {
      trade: { stock: { value: 0, max: 0 }, profit: 0 },
    });

    expect(vaultTrade(real(storehouse), l)).toBeUndefined();
    expect(vaultTrade(real(bare), l)).toEqual([]);
  });
});

describe("creatures off defence", () => {
  it("counts the owner's creatures kept off defence in a creature room", async () => {
    // Arrange
    const { world, character } = await setup();
    const kept = await world.port.createActor({ name: "Sword", type: "npc" });
    const guard = await world.port.createActor({ name: "Armor", type: "npc" });
    for (const actor of [kept, guard]) {
      world.documents.set(actor.uuid, actor);
      await actor.setFlag(M, "role", "creature");
      await actor.setFlag(M, "ownerUuid", character.uuid);
    }
    await kept.setFlag(M, "defends", false);
    const forge = room(character, CONSTRUCT_FORGE, {
      defenders: { value: [kept.uuid, guard.uuid, "Actor.gone"], max: 3 },
    });
    const barrack = room(character, "barrack", {
      type: { value: "special", subtype: "barrack" },
      defenders: { value: [kept.uuid], max: 12 },
    });

    // Act
    const forgeOff = offDefence(real(forge), world.port);
    const barrackOff = offDefence(real(barrack), world.port);

    // Assert
    expect(forgeOff).toBe(1);
    expect(barrackOff).toBe(0);
  });
});

describe("travelDestination", () => {
  it("gives the running Travel's destination, empty when unknown, none when still", async () => {
    // Arrange
    const { character, bastion } = await setup();
    const still = travelDestination(character, bastion);
    const helm = room(character, LYRANDAR_HELM, {
      progress: RUNNING("empower"),
    });
    const unknown = travelDestination(character, bastion);
    await record(bastion, helm, "empower", {
      note: { kind: "travel", destination: "Sharn" },
    });

    // Act
    const known = travelDestination(character, bastion);

    // Assert
    expect(still).toBeUndefined();
    expect(unknown).toBe("");
    expect(known).toBe("Sharn");
  });
});
