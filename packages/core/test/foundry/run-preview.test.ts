import { describe, expect, it } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import type { QueuedOrder } from "../../src/domain/week-plan.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  busyWeeks,
  ownerPreview,
  runOwners,
  type PreviewDeps,
} from "../../src/foundry/run-preview.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

const order = (id: string, gold = 10): QueuedOrder => ({
  id,
  activityId: "craftOrder000000",
  order: "research",
  config: { costs: { days: 7, gold } },
  label: `Research ${id}`,
});

async function setup(settings: Partial<ModuleSettings> = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "library");
  await character.update({ "system.currency.gp": 40 });
  const bastion = await ensureStorage(world, character);
  await bastion.update({
    "system.currency": { pp: 1, gp: 5, ep: 0, sp: 0, cp: 0 },
  });
  const deps: PreviewDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    gm: memoryGmState(),
  };
  const room = facility as unknown as FacilityItem;
  return { world, character, facility, room, bastion, deps };
}

describe("busyWeeks", () => {
  it.each([
    ["free", {}, 0],
    [
      "finishing this week",
      { system: { progress: { value: 3, max: 7, order: "craft" } } },
      1,
    ],
    [
      "two weeks from done",
      { system: { progress: { value: 0, max: 14, order: "craft" } } },
      2,
    ],
    [
      "shut down, with an order paused",
      {
        system: {
          disabled: true,
          progress: { value: 0, max: 7, order: "craft" },
        },
      },
      2,
    ],
  ])("is %s: %o", async (_name, change, weeks) => {
    const { world, facility, room } = await setup();
    await facility.update(change);

    expect(busyWeeks(room, 7, world.port)).toBe(weeks);
  });

  it("is unknown while the room waits for payment", async () => {
    // Arrange
    const { world, facility, room, bastion } = await setup();
    await bastion.setFlag(
      M,
      "ledger.e",
      createEntry({
        id: "e",
        facilityId: facility.id,
        source: "order",
        order: "research",
        amountGp: 10,
        status: "awaiting",
        createdAt: 0,
      }),
    );

    // Act
    const weeks = busyWeeks(room, 7, world.port);

    // Assert
    expect(weeks).toBeNull();
  });
});

describe("runOwners", () => {
  it("lists characters with a bastion by name, with where each is now", async () => {
    // Arrange
    const { world, deps, bastion } = await setup();
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: true });
    const other = characterWithFacility(world).character;
    other.name = "Aria";
    await ensureStorage(world, other);
    world.actors.push(new FakeActor({ name: "No rooms", type: "character" }));

    // Act
    const owners = runOwners(deps);

    // Assert
    expect(owners.map((o) => [o.name, o.availability])).toEqual([
      ["Aria", "present"],
      ["Hero", "in-touch"],
    ]);
  });
});

describe("ownerPreview", () => {
  it("schedules the queued orders and counts the owner's coins and the purse", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    await bastion.setFlag(M, `weekPlan.${facility.id}`, {
      queue: [order("a", 30)],
      repeat: [],
    });

    // Act
    const preview = ownerPreview(character, "present", 4, deps);

    // Assert
    expect(preview).toMatchObject({
      givesOrders: true,
      orders: [{ room: "Smithy", label: "Research a", week: 1, costGp: 30 }],
      totalGp: 30,
      moneyGp: 55,
      shortGp: 0,
    });
  });

  it("counts only the purse for an owner away, as the setting says", async () => {
    const { character, deps } = await setup();

    expect(ownerPreview(character, "in-touch", 4, deps).moneyGp).toBe(15);
  });

  it("counts the owner's coins too when the setting is off", async () => {
    const { character, deps } = await setup({ awayPaysFromPurse: false });

    expect(ownerPreview(character, "in-touch", 4, deps).moneyGp).toBe(55);
  });
});
