import { describe, expect, it } from "vitest";
import {
  addOrder,
  removeOrder,
  type QueuedOrder,
} from "../../src/domain/week-plan.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  editPlan,
  forgetRoom,
  readPlan,
  type PlanDeps,
} from "../../src/foundry/week-plan-store.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

const order = (id: string): QueuedOrder => ({
  id,
  activityId: "dnd5eFacOrder000",
  order: "craft",
  config: { costs: { days: 7, gold: 10 }, craft: { item: "Item.sword" } },
  label: `Craft ${id}`,
});

async function setup(canManage = true) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const deps: PlanDeps = {
    port: world.port,
    serial: createSerializer(),
    canManage: () => canManage,
  };
  return { world, character, facility, bastion, deps };
}

describe("the week plan store", () => {
  it("saves a room's plan on the bastion actor, the repeat as a list", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();

    // Act
    const outcome = await editPlan(
      character,
      facility.id,
      (plan) => addOrder(plan, facility.id, order("a")),
      deps,
    );

    // Assert
    expect(outcome).toBe("saved");
    expect(bastion.getFlag(M, `weekPlan.${facility.id}`)).toEqual({
      queue: [order("a")],
      repeat: [],
    });
    expect(readPlan(bastion).plan[facility.id]?.queue).toEqual([order("a")]);
  });

  it("removes a room that ends up empty", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    await editPlan(
      character,
      facility.id,
      (p) => addOrder(p, facility.id, order("a")),
      deps,
    );

    // Act
    await editPlan(
      character,
      facility.id,
      (p) => removeOrder(p, facility.id, "a"),
      deps,
    );

    // Assert
    expect(bastion.getFlag(M, `weekPlan.${facility.id}`)).toBeUndefined();
  });

  it("runs edits one at a time, each on the last one's result", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();

    // Act
    await Promise.all(
      ["a", "b", "c"].map((id) =>
        editPlan(
          character,
          facility.id,
          (p) => addOrder(p, facility.id, order(id)),
          deps,
        ),
      ),
    );

    // Assert
    expect(readPlan(bastion).plan[facility.id]?.queue.map((o) => o.id)).toEqual(
      ["a", "b", "c"],
    );
  });

  it("drops unreadable entries of the room it saves", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    await bastion.setFlag(M, `weekPlan.${facility.id}`, {
      queue: [order("a"), { id: "junk" }],
      repeat: [],
    });

    // Act
    const before = readPlan(bastion).dropped;
    await editPlan(character, facility.id, (p) => p, deps);

    // Assert
    expect(before).toBe(1);
    expect(readPlan(bastion).dropped).toBe(0);
  });

  it("refuses someone who isn't an owner or a GM", async () => {
    const { character, facility, bastion, deps } = await setup(false);

    const outcome = await editPlan(
      character,
      facility.id,
      (p) => addOrder(p, facility.id, order("a")),
      deps,
    );

    expect(outcome).toBe("forbidden");
    expect(bastion.getFlag(M, "weekPlan")).toBeUndefined();
  });

  it("says when the bastion isn't set up", async () => {
    // Arrange
    const { world, deps } = await setup();
    const fresh = characterWithFacility(world);

    // Act
    const outcome = await editPlan(
      fresh.character,
      fresh.facility.id,
      (p) => p,
      deps,
    );

    // Assert
    expect(outcome).toBe("no-bastion");
  });

  it("forgets a removed room's plan", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    await editPlan(
      character,
      facility.id,
      (p) => addOrder(p, facility.id, order("a")),
      deps,
    );

    // Act
    await forgetRoom(bastion, facility.id);

    // Assert
    expect(readPlan(bastion).plan).toEqual({});
  });
});
