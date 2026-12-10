import { describe, expect, it, vi } from "vitest";
import type { FormDialog } from "../../src/foundry/outcome-ask.ts";
import {
  chooseTrainees,
  trainingCardButtons,
} from "../../src/foundry/train-choose.ts";
import { askTrainees } from "../../src/foundry/trainee-dialog.ts";
import {
  trainingPanelHtml,
  wireTrainButtons,
} from "../../src/foundry/training-list.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup(trainer = "skills", owner = true) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "trainingArea");
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "trainings", {
    t1: { id: "t1", facilityId: facility.id, room: "Yard", trainer, turn: 1 },
  });
  const deps = {
    port: world.port,
    askGm: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "trained" }),
    ),
    onError: vi.fn(),
    canManage: () => owner,
    isGM: () => false,
  };
  return { world, character, bastion, deps };
}

/** The deps with the dialog's chunk answering `askTrainees` with `ask`. */
function withDialog<T extends object>(deps: T, ask: unknown) {
  return {
    ...deps,
    outcomeAsk: () =>
      Promise.resolve({
        askNote: vi.fn(),
        askDrinker: vi.fn(),
        askTrainees: ask,
      }) as never,
  };
}

const candidates = [
  { uuid: "Actor.a", name: "Ann <b>" },
  { uuid: "Actor.b", name: "Bo" },
];

describe("askTrainees", () => {
  it("lists the party with a skill for each, and reads who was ticked", async () => {
    // Arrange
    const world = fakeWorld();
    const form = vi.fn<FormDialog>(() =>
      Promise.resolve({
        "trainee-1": "Actor.b",
        "pick-1": "ste",
        "pick-0": "acr",
      }),
    );

    // Act
    const trainees = await askTrainees(
      {
        room: "Yard",
        trainer: "skills",
        candidates,
        ticked: "Actor.a",
      },
      world.port,
      form,
    );

    // Assert
    expect(trainees).toEqual([{ uuid: "Actor.b", skill: "ste" }]);
    const content = form.mock.calls[0]?.[1] ?? "";
    expect(content).toContain("Ann &lt;b&gt;");
    expect(content).toContain('name="trainee-0" value="Actor.a" checked');
    expect(content).toContain('name="pick-1"');
  });

  it("offers the Harper's three skills, and reads only those", async () => {
    // Arrange
    const world = fakeWorld();
    const form = vi.fn<FormDialog>(() =>
      Promise.resolve({
        "trainee-0": "Actor.a",
        "pick-0": "dec",
        "trainee-1": "Actor.b",
        "pick-1": "ste",
      }),
    );

    // Act
    const trainees = await askTrainees(
      { room: "Hideout", trainer: "harper", candidates, ticked: "Actor.a" },
      world.port,
      form,
    );

    // Assert
    expect(trainees).toEqual([{ uuid: "Actor.a", skill: "dec" }]);
    const content = form.mock.calls[0]?.[1] ?? "";
    expect(content).toContain('value="dec"');
    expect(content).toContain('value="inv"');
    expect(content).toContain('value="prf"');
    expect(content).not.toContain('value="ste"');
  });

  it("offers weapons to Weapon Expert and nothing to pick for the others", async () => {
    // Arrange
    const world = fakeWorld();
    const weapons = [{ key: "longsword", name: "Longsword" }];
    const form = vi.fn<FormDialog>(() =>
      Promise.resolve({ "trainee-0": "Actor.a", "pick-0": "longsword" }),
    );
    const plain = vi.fn<FormDialog>(() =>
      Promise.resolve({ "trainee-0": "Actor.a" }),
    );

    // Act
    const armed = await askTrainees(
      { room: "Yard", trainer: "weapon", candidates, ticked: "" },
      world.port,
      form,
      () => weapons,
    );
    const battle = await askTrainees(
      { room: "Yard", trainer: "battle", candidates, ticked: "" },
      world.port,
      plain,
    );

    // Assert
    expect(armed).toEqual([{ uuid: "Actor.a", weapon: "longsword" }]);
    expect(battle).toEqual([{ uuid: "Actor.a" }]);
    expect(plain.mock.calls[0]?.[1]).not.toContain("<select");
  });

  it("gives nothing for a closed dialog or nobody ticked", async () => {
    const world = fakeWorld();
    const closed = vi.fn<FormDialog>(() => Promise.resolve(null));
    const none = vi.fn<FormDialog>(() => Promise.resolve({}));
    const q = {
      room: "Yard",
      trainer: "battle" as const,
      candidates,
      ticked: "",
    };
    expect(await askTrainees(q, world.port, closed)).toBeNull();
    expect(await askTrainees(q, world.port, none)).toBeNull();
  });
});

describe("chooseTrainees", () => {
  it("sends the trainees for a waiting training to the GM's client", async () => {
    // Arrange
    const ctx = await setup();
    const ask = vi.fn(() =>
      Promise.resolve([{ uuid: ctx.character.uuid, skill: "ste" as const }]),
    );

    // Act
    await chooseTrainees(ctx.character.uuid, "t1", withDialog(ctx.deps, ask));

    // Assert
    expect(ctx.deps.askGm).toHaveBeenCalledWith("benefitAction", {
      characterUuid: ctx.character.uuid,
      action: "train",
      choiceId: "t1",
      trainees: [{ uuid: ctx.character.uuid, skill: "ste" }],
    });
  });

  it("asks nothing for a training gone or a user who can't manage it", async () => {
    const gone = await setup();
    const other = await setup("skills", false);
    const ask = vi.fn(() => Promise.resolve([{ uuid: "Actor.a" }]));
    await chooseTrainees(gone.character.uuid, "t9", withDialog(gone.deps, ask));
    expect(gone.world.notices.at(-1)?.level).toBe("warn");
    await chooseTrainees(
      other.character.uuid,
      "t1",
      withDialog(other.deps, ask),
    );
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("the training's buttons", () => {
  it("lists waiting trainings, with a button for whoever may answer", async () => {
    const owner = await setup();
    const other = await setup("skills", false);
    expect(
      trainingPanelHtml(owner.character, owner.bastion, owner.deps, l),
    ).toContain('class="ib-btn ib-primary" data-ib-train="t1"');
    const shown = trainingPanelHtml(
      other.character,
      other.bastion,
      other.deps,
      l,
    );
    expect(shown).toMatch(
      /^<section class="ib-card"><h3 class="ib-card-title">[^<]*trainings<\/h3>/,
    );
    expect(shown).toContain("Yard");
    expect(shown).not.toContain("data-ib-train");
  });

  it("puts the button on the card while the training waits", async () => {
    // Arrange
    const ctx = await setup();
    const html: string[] = [];
    const box = {
      insertAdjacentHTML: (_p: string, text: string) => html.push(text),
      querySelectorAll: () => [],
    } as unknown as Element;
    const card = (id: unknown) => ({
      getFlag: (_s: string, key: string) =>
        key === "trainingId" ? id : undefined,
    });

    // Act
    trainingCardButtons(box, card("t1"), ctx.character, ctx.deps);
    trainingCardButtons(box, card("t9"), ctx.character, ctx.deps);

    // Assert
    expect(html).toHaveLength(1);
    expect(html[0]).toContain('data-ib-train="t1"');
  });

  it("loads the dialogs on a click and asks for the trainees", async () => {
    // Arrange
    const ctx = await setup();
    const listeners: (() => void)[] = [];
    const button = {
      disabled: false,
      dataset: { ibTrain: "t1", ibCharacter: ctx.character.uuid },
      addEventListener: (_e: string, fn: () => void) => listeners.push(fn),
    };
    const root = { querySelectorAll: () => [button] } as unknown as ParentNode;
    const ask = vi.fn(() =>
      Promise.resolve([{ uuid: ctx.character.uuid, skill: "acr" as const }]),
    );

    // Act
    wireTrainButtons(root, withDialog(ctx.deps, ask));
    listeners[0]?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(ask).toHaveBeenCalled();
    expect(ctx.deps.askGm).toHaveBeenCalledWith(
      "benefitAction",
      expect.objectContaining({ choiceId: "t1" }),
    );
  });

  it("opens one dialog when Who trained? is pressed twice, in the window or on the card", async () => {
    // Arrange
    const ctx = await setup();
    const clicks: (() => void)[] = [];
    const button = () => ({
      disabled: false,
      dataset: { ibTrain: "t1", ibCharacter: ctx.character.uuid },
      addEventListener: (_e: string, fn: () => void) => clicks.push(fn),
    });
    const inWindow = button();
    const onCard = button();
    const ask = vi.fn(() => new Promise(() => undefined));
    const deps = withDialog(ctx.deps, ask);
    const card = {
      getFlag: (_s: string, key: string) =>
        key === "trainingId" ? "t1" : undefined,
    };

    // Act
    wireTrainButtons(
      { querySelectorAll: () => [inWindow] } as unknown as ParentNode,
      deps,
    );
    trainingCardButtons(
      {
        insertAdjacentHTML: () => undefined,
        querySelectorAll: () => [onCard],
      } as unknown as Element,
      card,
      ctx.character,
      deps,
    );
    for (const click of clicks) {
      click();
      click();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
