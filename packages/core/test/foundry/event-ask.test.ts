import { describe, expect, it, vi } from "vitest";
import type { ChoiceDeps } from "../../src/foundry/choice-buttons.ts";
import {
  defenderRows,
  eventAskWith,
  potionFilters,
  scrollFilters,
  type AskDialogs,
} from "../../src/foundry/event-ask.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const AID = { id: "c1", kind: "aid" as const, turn: 1 };
const FIND = { id: "d1", kind: "discovery" as const, turn: 1 };

async function setup(dialogs: Partial<AskDialogs> = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "barrack", {
    defenders: { value: ["Actor.d1", "Actor.d1"], max: 12 },
  });
  facility.name = "Barrack";
  const bastion = await ensureStorage(world, character);
  const deps: ChoiceDeps = {
    port: world.port,
    isGM: () => true,
    canManage: () => true,
    askGm: vi.fn(() => Promise.resolve({ ok: true as const, value: "sent" })),
    tell: () => true,
    onError: vi.fn(),
  };
  const live: AskDialogs = {
    browseItem: vi.fn(() => Promise.resolve("Compendium.dnd5e.x.Item.y")),
    confirm: vi.fn(() => Promise.resolve(true)),
    ticks: vi.fn(() => Promise.resolve([] as string[])),
    ...dialogs,
  };
  return { world, character, facility, bastion, deps, live };
}

describe("the browser's locks", () => {
  it("locks potions to Uncommon, the Mundane box too", () => {
    expect(potionFilters()).toEqual({
      filters: {
        locked: {
          documentClass: "Item",
          types: new Set(["consumable"]),
          exclusive: true,
          additional: {
            type: { potion: 1 },
            rarity: { uncommon: 1, _blank: -1 },
          },
        },
      },
    });
  });

  it("locks spells to levels 2 and 3", () => {
    expect(scrollFilters()).toMatchObject({
      filters: {
        locked: {
          types: new Set(["spell"]),
          exclusive: true,
          additional: { level: { min: 2, max: 3 } },
        },
      },
    });
  });
});

describe("defenderRows", () => {
  it("lists each defender slot, then each guest mercenary", async () => {
    // Arrange
    const { world, character, facility, bastion } = await setup();
    await bastion.setFlag(M, "guests", { mercenaries: 1, monster: false });

    // Act
    const rows = defenderRows(character, world.port);

    // Assert
    expect(rows.map((r) => r.value)).toEqual([
      `${facility.id}|0|Actor.d1`,
      `${facility.id}|1|Actor.d1`,
      "merc",
    ]);
    expect(rows[1]?.label).toBe(`Barrack: ${M}.events.aid.defender (2)`);
  });
});

describe("sending defenders", () => {
  it("sends the ticked slots and mercenaries to the GM's client", async () => {
    // Arrange
    const ticks = vi.fn(() => Promise.resolve(["x|1|Actor.d1", "merc"]));
    const { character, deps, live } = await setup({ ticks });

    // Act
    const answer = await eventAskWith(live).sendDefenders(character, AID, deps);

    // Assert
    expect(answer).toEqual({ ok: true, value: "sent" });
    expect(deps.askGm).toHaveBeenCalledWith("eventAnswer", {
      characterUuid: character.uuid,
      choiceId: "c1",
      answer: {
        how: "send",
        picks: [{ facilityId: "x", index: 1, actorUuid: "Actor.d1" }],
        mercenaries: 1,
      },
    });
    expect(String((ticks.mock.calls[0] as unknown[])[1])).toContain(
      'name="defender"',
    );
  });

  it("asks nothing when nobody is ticked or the dialog is closed", async () => {
    // Arrange
    const closed = await setup({ ticks: () => Promise.resolve(null) });
    const empty = await setup();

    // Act
    const a = await eventAskWith(closed.live).sendDefenders(
      closed.character,
      AID,
      closed.deps,
    );
    const b = await eventAskWith(empty.live).sendDefenders(
      empty.character,
      AID,
      empty.deps,
    );

    // Assert
    expect(a).toBeUndefined();
    expect(b).toBeUndefined();
    expect(closed.deps.askGm).not.toHaveBeenCalled();
    expect(empty.world.notices.at(-1)?.message).toBe(`${M}.events.aid.pickOne`);
  });

  it("says so when there are no defenders left to send", async () => {
    // Arrange
    const { world, character, facility, deps, live } = await setup();
    await facility.update({ "system.defenders.value": [] });

    // Act
    const answer = await eventAskWith(live).sendDefenders(character, AID, deps);

    // Assert
    expect(answer).toBeUndefined();
    expect(world.notices.at(-1)?.message).toBe(`${M}.events.aid.noneLeft`);
    expect(live.ticks).not.toHaveBeenCalled();
  });
});

describe("picking a discovery", () => {
  it("asks for the potion picked in the browser, after confirming", async () => {
    // Arrange
    const { world, character, deps, live } = await setup();
    world.documents.set("Compendium.dnd5e.x.Item.y", { name: "Potion" });

    // Act
    const answer = await eventAskWith(live).pickPotion(character, FIND, deps);

    // Assert
    expect(answer).toEqual({ ok: true, value: "sent" });
    expect(live.confirm).toHaveBeenCalledWith(
      `${M}.events.names.magical-discovery`,
      `${M}.events.discovery.confirm.potion {"item":"Potion"}`,
    );
    expect(deps.askGm).toHaveBeenCalledWith(
      "eventAnswer",
      expect.objectContaining({
        answer: { how: "potion", itemUuid: "Compendium.dnd5e.x.Item.y" },
      }),
    );
  });

  it("asks for a scroll of the spell picked", async () => {
    // Arrange
    const { character, deps, live } = await setup();

    // Act
    await eventAskWith(live).pickScroll(character, FIND, deps);

    // Assert
    expect(live.browseItem).toHaveBeenCalledWith(scrollFilters());
    expect(deps.askGm).toHaveBeenCalledWith(
      "eventAnswer",
      expect.objectContaining({
        answer: { how: "scroll", spellUuid: "Compendium.dnd5e.x.Item.y" },
      }),
    );
  });

  it("asks nothing when the browser or the confirmation is closed", async () => {
    // Arrange
    const none = await setup({ browseItem: () => Promise.resolve(null) });
    const no = await setup({ confirm: () => Promise.resolve(false) });

    // Act
    await eventAskWith(none.live).pickPotion(none.character, FIND, none.deps);
    await eventAskWith(no.live).pickPotion(no.character, FIND, no.deps);

    // Assert
    expect(none.deps.askGm).not.toHaveBeenCalled();
    expect(no.deps.askGm).not.toHaveBeenCalled();
  });

  it("opens one dialog per choice at a time", async () => {
    // Arrange
    let finish = (_uuid: string | null): void => undefined;
    const browseItem = vi.fn(
      () => new Promise<string | null>((resolve) => (finish = resolve)),
    );
    const { character, deps, live } = await setup({ browseItem });
    const ask = eventAskWith(live);

    // Act
    const first = ask.pickPotion(character, FIND, deps);
    const second = await ask.pickScroll(character, FIND, deps);
    finish(null);
    await first;

    // Assert
    expect(second).toBeUndefined();
    expect(browseItem).toHaveBeenCalledOnce();
  });
});
