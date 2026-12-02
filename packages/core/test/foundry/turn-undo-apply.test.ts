import { describe, expect, it, vi } from "vitest";
import type { UndoPlan } from "../../src/domain/turn-plan.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { applyUndo, UndoStopped } from "../../src/foundry/turn-undo-apply.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const EMPTY: UndoPlan = {
  blockers: [],
  fields: [],
  coins: [],
  remove: [],
  restore: [],
  cards: [],
};

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const effects = {
    deleted: [] as string[],
    created: [] as { data: object[]; options?: object }[],
  };
  Object.assign(character, {
    deleteEmbeddedDocuments: (_t: string, ids: string[]) => {
      effects.deleted.push(...ids);
      return Promise.resolve();
    },
    createEmbeddedDocuments: (_t: string, data: object[], options?: object) => {
      effects.created.push({ data, ...(options ? { options } : {}) });
      return Promise.resolve();
    },
  });
  const bear = new FakeActor({
    name: "Bear",
    type: "npc",
    flags: {
      "immersive-bastions": { ownerUuid: character.uuid, role: "creature" },
    },
  });
  const ann = new FakeActor({
    name: "Ann",
    type: "npc",
    flags: {
      "immersive-bastions": {
        ownerUuid: character.uuid,
        role: "hireling",
        status: "dead",
      },
    },
  });
  world.actors.push(bear, ann);
  const page = { id: "p1", delete: vi.fn(() => Promise.resolve()) };
  const card = {
    id: "card1",
    system: { items: [{ uuid: "x", claimed: false }] },
    update: vi.fn(() => Promise.resolve()),
  };
  await bastion.setFlag("immersive-bastions", "loreJournal", "j1");
  const gm = memoryGmState();
  const env = {
    port: world.port,
    gm,
    messages: () => [card as unknown as ChatMessageDocument],
    journals: {
      get: (id: string) =>
        id === "j1"
          ? {
              id: "j1",
              pages: [{ ...page, name: "Q", ownership: { default: 0 } }],
            }
          : undefined,
    },
  };
  return {
    world,
    character,
    facility,
    bastion,
    effects,
    bear,
    ann,
    page,
    card,
    gm,
    env,
  };
}

describe("applyUndo", () => {
  it("writes effects, staff, pages, dnd5e's card and the character's coins", async () => {
    // Arrange
    const s = await setup();
    const plan: UndoPlan = {
      ...EMPTY,
      fields: [
        { doc: `staff:${s.ann.id}`, path: "flags.immersive-bastions.status" },
        { doc: "gm", path: "turn", value: 2 },
      ],
      coins: [
        { doc: "character", value: { pp: 0, gp: 9, ep: 0, sp: 0, cp: 0 } },
      ],
      remove: [`effect:e2`, `staff:${s.bear.id}`, "page:j1.p1"],
      restore: [{ doc: "effect:e1", data: { _id: "e1", name: "Fortified" } }],
      cards: ["card1"],
    };

    // Act
    await applyUndo(s.character, s.bastion, plan, 3, s.env);

    // Assert
    expect(s.effects.deleted).toEqual(["e2"]);
    expect(s.effects.created).toEqual([
      { data: [{ _id: "e1", name: "Fortified" }], options: { keepId: true } },
    ]);
    expect(s.bear.deleted).toBe(true);
    expect(s.ann.getFlag("immersive-bastions", "status")).toBeUndefined();
    expect(s.page.delete).toHaveBeenCalled();
    expect(s.card.update).toHaveBeenCalledWith({
      "system.items": [{ uuid: "x", claimed: true }],
      "system.gold.claimed": true,
    });
    expect(s.character.system.currency).toMatchObject({ gp: 9 });
    expect(s.gm.get(s.bastion.id).turn).toBe(2);
  });

  it("says which steps were done when one fails", async () => {
    // Arrange
    const s = await setup();
    s.ann.update = () => Promise.reject(new Error("db"));
    const plan: UndoPlan = {
      ...EMPTY,
      fields: [
        { doc: `staff:${s.ann.id}`, path: "flags.immersive-bastions.status" },
      ],
    };

    // Act
    const run = applyUndo(s.character, s.bastion, plan, 3, s.env);

    // Assert
    await expect(run).rejects.toBeInstanceOf(UndoStopped);
    await run.catch((error: unknown) => {
      expect((error as UndoStopped).done).toEqual([
        "facilities",
        "character",
        "effects",
      ]);
      expect((error as UndoStopped).failed).toBe("staff");
    });
  });

  it("stops when a document the plan named is gone", async () => {
    // Arrange
    const s = await setup();
    const plan: UndoPlan = { ...EMPTY, remove: ["staff:nobody"] };

    // Act
    const run = applyUndo(s.character, s.bastion, plan, 3, s.env);

    // Assert
    await expect(run).rejects.toMatchObject({ failed: "staff" });
  });
});
