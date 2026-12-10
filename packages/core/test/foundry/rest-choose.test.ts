import { describe, expect, it, vi } from "vitest";
import { REST_ACTION } from "../../src/foundry/rest-wiring.ts";
import {
  chooseRest,
  restChoiceButtons,
} from "../../src/foundry/rest-choose.ts";
import type { OutcomeAsk } from "../../src/foundry/research-ask.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

async function setup(options: { gm?: boolean; owner?: boolean } = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "observatory");
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "gifts", {
    g1: { id: "g1", facilityId: facility.id, room: "Observatory", turn: 1 },
  });
  const askGift = vi.fn(() =>
    Promise.resolve({
      charm: "darkvision" as const,
      targetUuid: character.uuid,
    }),
  );
  const askGm = vi.fn(() =>
    Promise.resolve({ ok: true as const, value: "given" }),
  );
  const deps = {
    port: world.port,
    askGm,
    isGM: () => options.gm ?? false,
    canManage: () => options.owner ?? true,
    onError: vi.fn(),
    outcomeAsk: () => Promise.resolve({ askGift } as unknown as OutcomeAsk),
  };
  return { world, character, bastion, deps, askGift, askGm };
}

describe("chooseRest for the Observatory", () => {
  it("asks the pick in the dialog and sends it to the GM's client", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    await chooseRest("gift", ctx.character.uuid, "g1", ctx.deps);

    // Assert
    expect(ctx.askGift).toHaveBeenCalledWith(
      {
        room: "Observatory",
        candidates: [{ uuid: ctx.character.uuid, name: "Hero" }],
        ticked: ctx.character.uuid,
      },
      ctx.world.port,
    );
    expect(ctx.askGm).toHaveBeenCalledWith(REST_ACTION, {
      characterUuid: ctx.character.uuid,
      action: "gift",
      choiceId: "g1",
      charm: "darkvision",
      targetUuid: ctx.character.uuid,
    });
  });

  it("says so when the choice is gone, and asks nothing for a stranger", async () => {
    const ctx = await setup();
    await chooseRest("gift", ctx.character.uuid, "nope", ctx.deps);
    expect(ctx.world.notices.at(-1)?.message).toBe(`${M}.rests.choice.gone`);
    const stranger = await setup({ owner: false });
    await chooseRest("gift", stranger.character.uuid, "g1", stranger.deps);
    expect(stranger.askGift).not.toHaveBeenCalled();
  });
});

describe("restChoiceButtons", () => {
  function container() {
    const buttons: { listeners: Map<string, () => void> }[] = [];
    let html = "";
    return {
      get html() {
        return html;
      },
      insertAdjacentHTML: (_where: string, more: string) => {
        html += more;
      },
      querySelectorAll: () => {
        const found = [...html.matchAll(/data-ib-rest-choice/g)].map(() => {
          const listeners = new Map<string, () => void>();
          const button = {
            listeners,
            disabled: false,
            addEventListener: (name: string, fn: () => void) =>
              listeners.set(name, fn),
          };
          buttons.push(button);
          return button;
        });
        return found;
      },
      buttons,
    };
  }
  const message = (flags: Record<string, unknown>) => ({
    getFlag: (scope: string, key: string) =>
      scope === M ? flags[key] : undefined,
  });

  it("adds a Pick button while the gift waits, for an owner or a GM", async () => {
    const ctx = await setup();
    const box = container();
    restChoiceButtons(
      box as unknown as Element,
      message({ giftId: "g1" }),
      ctx.character,
      ctx.deps,
    );
    expect(box.html).toContain(`${M}.rests.gift.pick`);
    expect(box.html).toContain(
      '<div class="card-buttons immersive-bastions-buttons ib-row"><button type="button" class="ib-btn" data-ib-rest-choice>',
    );
    box.buttons[0]?.listeners.get("click")?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ctx.askGift).toHaveBeenCalled();
  });

  it("opens one dialog when Pick is pressed twice", async () => {
    // Arrange
    const ctx = await setup();
    const box = container();
    restChoiceButtons(
      box as unknown as Element,
      message({ giftId: "g1" }),
      ctx.character,
      ctx.deps,
    );
    const click = box.buttons[0]?.listeners.get("click");

    // Act
    click?.();
    click?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(ctx.askGift).toHaveBeenCalledTimes(1);
  });

  it("adds nothing once it is answered, or for someone else", async () => {
    const ctx = await setup();
    const box = container();
    restChoiceButtons(
      box as unknown as Element,
      message({ giftId: "gone" }),
      ctx.character,
      ctx.deps,
    );
    const other = await setup({ owner: false });
    restChoiceButtons(
      box as unknown as Element,
      message({ giftId: "g1" }),
      other.character,
      other.deps,
    );
    expect(box.html).toBe("");
  });
});

describe("the Theater's contributors", () => {
  it("asks who performed and sends it to the GM's client", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "theater", {
      t1: { id: "t1", facilityId: "f1", room: "Theater", turn: 1 },
    });
    const askTheater = vi.fn(() =>
      Promise.resolve({ contributors: [ctx.character.uuid], successes: 1 }),
    );
    const deps = {
      ...ctx.deps,
      outcomeAsk: () =>
        Promise.resolve({ askTheater } as unknown as OutcomeAsk),
    };

    // Act
    await chooseRest("theater", ctx.character.uuid, "t1", deps);

    // Assert
    expect(ctx.askGm).toHaveBeenCalledWith(REST_ACTION, {
      characterUuid: ctx.character.uuid,
      action: "theater",
      choiceId: "t1",
      contributors: [ctx.character.uuid],
      successes: 1,
    });
  });
});
