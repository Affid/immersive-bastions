import { describe, expect, it, vi } from "vitest";
import {
  addChoiceButtons,
  choiceButtonsHtml,
  choiceTitle,
  wireChoiceButtons,
  type ChoiceDeps,
  type EventAsk,
} from "../../src/foundry/choice-buttons.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
type Click = () => void;

interface FakeButton {
  readonly dataset: { ibChoice: string; ibChoiceId: string };
  disabled: boolean;
  click?: Click;
}

/** Just enough of a card or panel for the choice buttons. */
function fakeRoot() {
  const buttons: FakeButton[] = [];
  let removed = false;
  const root = {
    querySelector: (): unknown => null,
    insertAdjacentHTML: (_where: string, markup: string) => {
      for (const m of markup.matchAll(
        /data-ib-choice="([a-z0-9]+)" data-ib-choice-id="([A-Za-z0-9]+)"/g,
      ))
        buttons.push({
          dataset: { ibChoice: m[1] ?? "", ibChoiceId: m[2] ?? "" },
          disabled: false,
        });
    },
    querySelectorAll: () =>
      buttons.map((b) => ({
        dataset: b.dataset,
        get disabled() {
          return b.disabled;
        },
        set disabled(value: boolean) {
          b.disabled = value;
        },
        addEventListener: (_type: string, fn: Click) => {
          b.click = fn;
        },
        closest: () => ({
          remove: () => {
            removed = true;
          },
        }),
      })),
  };
  return { root, buttons, removed: () => removed };
}

async function setup(choice: object, manage = true) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "eventChoices", {
    [(choice as { id: string }).id]: choice,
  });
  const ask: EventAsk = {
    sendDefenders: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "sent" }),
    ),
    pickPotion: vi.fn(() => Promise.resolve(undefined)),
    pickScroll: vi.fn(() => Promise.resolve(undefined)),
  };
  const deps: ChoiceDeps = {
    port: world.port,
    isGM: () => manage,
    canManage: () => manage,
    askGm: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "declined" }),
    ),
    tell: vi.fn(() => true),
    onError: vi.fn(),
    eventAsk: (fn) => {
      fn(ask);
    },
  };
  return { world, character, bastion, deps, ask };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("choiceButtonsHtml", () => {
  it.each([
    ["opportunity", { ledgerId: "e1" }, ["decline"]],
    ["bribe", { ledgerId: "e1", facilityId: "f1" }, ["decline"]],
    ["aid", {}, ["send", "decline"]],
    ["discovery", {}, ["potion", "scroll", "decline"]],
    ["peace", { events: ["attack", "treasure"] }, ["take0", "take1"]],
    ["held", { event: "attack" }, ["apply", "decline"]],
  ])("offers a %s's answers", async (kind, extra, actions) => {
    // Arrange
    const choice = { id: "c1", kind, turn: 1, ...extra };
    const { character, deps } = await setup(choice);

    // Act
    const html = choiceButtonsHtml(
      choice as Parameters<typeof choiceButtonsHtml>[0],
      character,
      deps,
    );

    // Assert
    const found = [...html.matchAll(/data-ib-choice="([a-z0-9]+)"/g)].map(
      (m) => m[1],
    );
    expect(found).toEqual(actions);
    expect(html).toMatch(
      /^<div class="card-buttons immersive-bastions-choice ib-row" data-ib-choice-box>/,
    );
    expect(html.match(/<button type="button" class="ib-btn" /g)).toHaveLength(
      actions.length,
    );
  });

  it("names Inner Peace's events and calls a bribe's decline a refusal", async () => {
    // Arrange
    const { character, deps } = await setup({ id: "c1", kind: "aid", turn: 1 });

    // Act
    const peace = choiceButtonsHtml(
      { id: "p", kind: "peace", turn: 1, events: ["attack", "treasure"] },
      character,
      deps,
    );
    const bribe = choiceButtonsHtml(
      { id: "b", kind: "bribe", turn: 1, ledgerId: "e", facilityId: "f" },
      character,
      deps,
    );

    // Assert
    expect(peace).toContain(`${M}.events.buttons.take`);
    expect(peace).toContain(`${M}.events.names.treasure`);
    expect(bribe).toContain(`${M}.events.buttons.refuse`);
  });

  it("offers a held event's Apply and Dismiss to a GM, not to the owner", async () => {
    // Arrange
    const choice = {
      id: "h",
      kind: "held" as const,
      turn: 1,
      event: "attack" as const,
    };
    const { character, deps } = await setup(choice);
    const owner = { ...deps, isGM: () => false };

    // Act
    const gm = choiceButtonsHtml(choice, character, deps);
    const theirs = choiceButtonsHtml(choice, character, owner);

    // Assert
    expect(gm).toContain(`${M}.events.buttons.apply`);
    expect(gm).toContain(`${M}.events.buttons.dismiss`);
    expect(theirs).toBe("");
  });

  it("offers nothing to someone who can't manage the character", async () => {
    const choice = { id: "c1", kind: "aid" as const, turn: 1 };
    const { character, deps } = await setup(choice, false);

    expect(choiceButtonsHtml(choice, character, deps)).toBe("");
  });
});

describe("pressing a choice's buttons", () => {
  it("declines through the GM's client and drops the buttons once done", async () => {
    // Arrange
    const choice = { id: "c1", kind: "aid", turn: 1 };
    const { character, deps } = await setup(choice);
    const view = fakeRoot();
    view.root.insertAdjacentHTML(
      "beforeend",
      choiceButtonsHtml(choice as never, character, deps),
    );
    wireChoiceButtons(view.root as never, character, deps);

    // Act
    view.buttons.find((b) => b.dataset.ibChoice === "decline")?.click?.();
    await flush();

    // Assert
    expect(deps.askGm).toHaveBeenCalledWith("eventAnswer", {
      characterUuid: character.uuid,
      choiceId: "c1",
      answer: { how: "decline" },
    });
    expect(view.removed()).toBe(true);
  });

  it("takes Inner Peace's second event", async () => {
    // Arrange
    const choice = {
      id: "p1",
      kind: "peace",
      turn: 1,
      events: ["attack", "treasure"],
    };
    const { character, deps } = await setup(choice);
    const view = fakeRoot();
    view.root.insertAdjacentHTML(
      "beforeend",
      choiceButtonsHtml(choice as never, character, deps),
    );
    wireChoiceButtons(view.root as never, character, deps);

    // Act
    view.buttons.find((b) => b.dataset.ibChoice === "take1")?.click?.();
    await flush();

    // Assert
    expect(deps.askGm).toHaveBeenCalledWith(
      "eventAnswer",
      expect.objectContaining({ answer: { how: "take", pick: 1 } }),
    );
  });

  it("opens the defenders' dialog from the loaded chunk", async () => {
    // Arrange
    const choice = { id: "c1", kind: "aid", turn: 1 };
    const { character, deps, ask } = await setup(choice);
    const view = fakeRoot();
    view.root.insertAdjacentHTML(
      "beforeend",
      choiceButtonsHtml(choice as never, character, deps),
    );
    wireChoiceButtons(view.root as never, character, deps);

    // Act
    view.buttons.find((b) => b.dataset.ibChoice === "send")?.click?.();
    await flush();

    // Assert
    expect(ask.sendDefenders).toHaveBeenCalledWith(
      character,
      expect.objectContaining({ id: "c1" }),
      deps,
    );
    expect(deps.askGm).not.toHaveBeenCalled();
    expect(view.removed()).toBe(true);
  });

  it("keeps the button when the answer didn't go through, or the dialog was closed", async () => {
    // Arrange
    const choice = { id: "c1", kind: "discovery", turn: 1 };
    const { character, deps } = await setup(choice);
    const tell = vi.fn(() => false);
    const view = fakeRoot();
    view.root.insertAdjacentHTML(
      "beforeend",
      choiceButtonsHtml(choice as never, character, deps),
    );
    wireChoiceButtons(view.root as never, character, { ...deps, tell });

    // Act
    view.buttons.find((b) => b.dataset.ibChoice === "decline")?.click?.();
    view.buttons.find((b) => b.dataset.ibChoice === "potion")?.click?.();
    await flush();

    // Assert
    expect(view.buttons.every((b) => !b.disabled)).toBe(true);
    expect(view.removed()).toBe(false);
  });

  it("reports a failed request and lets the button be pressed again", async () => {
    // Arrange
    const choice = { id: "c1", kind: "aid", turn: 1 };
    const { character, deps } = await setup(choice);
    const askGm = vi.fn(() => Promise.reject(new Error("x")));
    const view = fakeRoot();
    view.root.insertAdjacentHTML(
      "beforeend",
      choiceButtonsHtml(choice as never, character, deps),
    );
    wireChoiceButtons(view.root as never, character, { ...deps, askGm });

    // Act
    view.buttons.find((b) => b.dataset.ibChoice === "decline")?.click?.();
    await flush();

    // Assert
    expect(deps.onError).toHaveBeenCalled();
    expect(view.buttons[1]?.disabled).toBe(false);
  });
});

describe("addChoiceButtons", () => {
  const message = (choiceId: unknown) =>
    ({
      getFlag: (_s: string, key: string) =>
        key === "choiceId" ? choiceId : undefined,
    }) as unknown as ChatMessageDocument;

  it("adds the buttons of a card's open choice", async () => {
    const { character, deps } = await setup({ id: "c1", kind: "aid", turn: 1 });
    const view = fakeRoot();

    addChoiceButtons(view.root as never, message("c1"), character, deps);

    expect(view.buttons.map((b) => b.dataset.ibChoice)).toEqual([
      "send",
      "decline",
    ]);
  });

  it("puts the answers in the card's Pay box, one row of buttons", async () => {
    // Arrange: an opportunity's card already holds the Pay button's box.
    const { character, deps } = await setup({
      id: "c1",
      kind: "opportunity",
      turn: 1,
      ledgerId: "e1",
    });
    const view = fakeRoot();
    const box = {
      attributes: new Map<string, string>(),
      markup: "",
      setAttribute(name: string, value: string) {
        this.attributes.set(name, value);
      },
      insertAdjacentHTML(_where: string, markup: string) {
        this.markup += markup;
        view.root.insertAdjacentHTML(_where, markup);
      },
    };
    const root = {
      ...view.root,
      querySelector: (selector: string) =>
        selector === ".immersive-bastions-buttons" ? box : null,
      insertAdjacentHTML: () => {
        throw new Error("a second box");
      },
    };

    // Act
    addChoiceButtons(root as never, message("c1"), character, deps);

    // Assert: Decline joined Pay; answering removes the whole box.
    expect(box.markup).toMatch(
      /^<button type="button" class="ib-btn" data-ib-choice="decline"/,
    );
    expect(box.attributes.has("data-ib-choice-box")).toBe(true);
    expect(view.buttons.map((b) => b.dataset.ibChoice)).toEqual(["decline"]);
  });

  it("adds nothing once the choice is answered, or without a choice", async () => {
    const { character, deps } = await setup({ id: "c1", kind: "aid", turn: 1 });
    const view = fakeRoot();

    addChoiceButtons(view.root as never, message("gone"), character, deps);
    addChoiceButtons(view.root as never, message(undefined), character, deps);
    addChoiceButtons(null, message("c1"), character, deps);

    expect(view.buttons).toEqual([]);
  });
});

describe("choiceTitle", () => {
  it("names the event a choice comes from", () => {
    const { port } = fakeWorld();

    expect(choiceTitle({ kind: "aid" }, port)).toBe(
      `${M}.events.names.request-for-aid`,
    );
    expect(choiceTitle({ kind: "peace" }, port)).toBe(
      `${M}.events.peace.title`,
    );
    expect(choiceTitle({ kind: "held", event: "attack" }, port)).toBe(
      `${M}.events.names.attack`,
    );
  });
});

describe("a held event's buttons", () => {
  it("asks the GM's client to apply it", async () => {
    // Arrange
    const choice = { id: "h", kind: "held", turn: 1, event: "attack" };
    const { character, deps } = await setup(choice);
    const { root, buttons } = fakeRoot();
    root.insertAdjacentHTML(
      "beforeend",
      choiceButtonsHtml(
        choice as Parameters<typeof choiceButtonsHtml>[0],
        character,
        deps,
      ),
    );

    // Act
    wireChoiceButtons(root as unknown as HTMLElement, character, deps);
    buttons[0]?.click?.();
    await flush();

    // Assert
    expect(deps.askGm).toHaveBeenCalledWith("eventAnswer", {
      characterUuid: character.uuid,
      choiceId: "h",
      answer: { how: "apply" },
    });
  });

  it("wires nothing for the owner, even on a GM's markup", async () => {
    // Arrange
    const choice = { id: "h", kind: "held", turn: 1, event: "attack" };
    const { character, deps } = await setup(choice);
    const { root, buttons } = fakeRoot();
    root.insertAdjacentHTML(
      "beforeend",
      choiceButtonsHtml(
        choice as Parameters<typeof choiceButtonsHtml>[0],
        character,
        deps,
      ),
    );

    // Act
    wireChoiceButtons(root as unknown as HTMLElement, character, {
      ...deps,
      isGM: () => false,
    });

    // Assert
    expect(buttons[0]?.click).toBeUndefined();
  });
});
