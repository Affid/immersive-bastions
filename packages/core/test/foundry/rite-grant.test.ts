import { describe, expect, it, vi } from "vitest";
import { grantRite } from "../../src/foundry/rite-grant.ts";
import { riteRecorder } from "../../src/foundry/rite-record.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";

interface Effect {
  id: string;
  flags: Record<string, unknown>;
  getFlag(s: string, k: string): unknown;
}

function withEffects(actor: FakeActor): {
  created: object[];
  deleted: string[];
} {
  const effects: Effect[] = [];
  const log = { created: [] as object[], deleted: [] as string[] };
  Object.assign(actor, {
    effects,
    createEmbeddedDocuments: vi.fn((type: string, data: readonly object[]) => {
      if (type === "ActiveEffect")
        for (const d of data) {
          log.created.push(d);
          const flags = (
            d as { flags: Record<string, Record<string, unknown>> }
          ).flags;
          effects.push({
            id: `e${String(effects.length)}`,
            flags,
            getFlag: (s, k) => flags[s]?.[k],
          });
        }
      return Promise.resolve([]);
    }),
    deleteEmbeddedDocuments: vi.fn((_type: string, ids: readonly string[]) => {
      log.deleted.push(...ids);
      for (const id of ids)
        effects.splice(
          effects.findIndex((e) => e.id === id),
          1,
        );
      return Promise.resolve([]);
    }),
  });
  return log;
}

async function setup(subtype: string, beneficiary: string | null = null) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, subtype);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, `orderRecords.${facility.id}`, {
    entryId: null,
    order: "empower",
    craftItem: null,
    quantity: 1,
    buildingSize: null,
    size: "roomy",
    trade: null,
    days: 7,
    costGp: 0,
    recruit: null,
    beneficiary,
    issuedAt: 0,
    by: "player1",
  });
  const deps = { port: world.port, recipients: () => ["player1", "gm1"] };
  return {
    world,
    character,
    facility: facility as unknown as FacilityItem,
    bastion,
    deps,
  };
}

describe("grantRite", () => {
  it("puts the Sanctum's 7-day rite on the recorded beneficiary, with a card", async () => {
    // Arrange
    const friend = new FakeActor({ name: "Friend", type: "character" });
    const ctx = await setup("sanctum", friend.uuid);
    ctx.world.documents.set(friend.uuid, friend);
    const log = withEffects(friend);

    // Act
    await grantRite(ctx.facility, ctx.deps);
    await grantRite(ctx.facility, ctx.deps);

    // Assert
    expect(log.created).toHaveLength(2);
    expect(log.deleted).toEqual(["e0"]);
    expect(log.created[0]).toMatchObject({
      name: `${M}.rests.rite.rites.name`,
      duration: { value: 7, units: "days" },
      origin: ctx.facility.uuid,
      transfer: false,
      flags: {
        [M]: {
          rite: {
            kind: "rites",
            ownerUuid: ctx.character.uuid,
            facilityId: ctx.facility.id,
          },
        },
      },
    });
    expect(ctx.world.messages).toHaveLength(2);
  });

  it("falls back to the owner when the named one isn't a character", async () => {
    const ctx = await setup("sanctum", "Actor.gone1");
    const log = withEffects(ctx.character);
    await grantRite(ctx.facility, ctx.deps);
    expect(log.created).toHaveLength(1);
  });

  it("puts the Demiplane's rite on its owner, whoever is named", async () => {
    const ctx = await setup("demiplane", "Actor.other1");
    const log = withEffects(ctx.character);
    await grantRite(ctx.facility, ctx.deps);
    expect(log.created[0]).toMatchObject({
      name: `${M}.rests.rite.resilience.name`,
      flags: { [M]: { rite: { kind: "resilience" } } },
    });
  });

  it("does nothing without a recorded Empower", async () => {
    const ctx = await setup("sanctum");
    await ctx.bastion.update({
      [`flags.${M}.orderRecords.${ctx.facility.id}.order`]: "craft",
    });
    const log = withEffects(ctx.character);
    await grantRite(ctx.facility, ctx.deps);
    expect(log.created).toEqual([]);
  });
});

describe("riteRecorder", () => {
  it("asks the GM's chunk only for a Sanctum's or Demiplane's Empower", async () => {
    const grant = vi.fn(() => Promise.resolve());
    const world = fakeWorld();
    const record = riteRecorder({
      services: () => Promise.resolve({ grantRite: grant } as never),
      port: world.port,
      recipients: () => [],
    });
    const room = (subtype: string) =>
      ({ system: { type: { subtype } } }) as unknown as FacilityItem;
    await record(room("sanctum"), "empower");
    await record(room("demiplane"), "empower");
    await record(room("sanctum"), "craft");
    await record(room("pub"), "empower");
    expect(grant).toHaveBeenCalledTimes(2);
  });
});
