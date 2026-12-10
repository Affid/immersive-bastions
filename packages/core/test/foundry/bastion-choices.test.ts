import { describe, expect, it, vi } from "vitest";
import {
  choicesPanelHtml,
  wireChoicesPanel,
  type ChoicePanelDeps,
} from "../../src/foundry/bastion-choices.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const T = `${M}.bastion.choices`;
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    isGM: () => true,
    canManage: () => true,
    askGm: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "declined" }),
    ),
    onError: vi.fn(),
  } as unknown as ChoicePanelDeps;
  return { world, character, bastion, deps };
}

describe("the Overview's open choices", () => {
  it("lists each open choice with its buttons", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "eventChoices", {
      a: { id: "a", kind: "aid", turn: 1 },
    });

    // Act
    const html = choicesPanelHtml(character, bastion, deps, l);

    // Assert
    expect(html).toMatch(
      /^<section class="ib-card" data-ib-choices><h3 class="ib-card-title">/,
    );
    expect(html).toContain(`${T}.title`);
    expect(html).toContain('data-ib-guide-link="events"');
    expect(html).toContain(`${T}.waiting`);
    expect(html).toContain('data-ib-choice="send"');
  });

  it("shows a held event to a GM only, with its Apply and Dismiss", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "eventChoices", {
      h: { id: "h", kind: "held", turn: 1, event: "attack" },
    });
    const owner = { ...deps, isGM: () => false };

    // Act
    const gm = choicesPanelHtml(character, bastion, deps, l);
    const theirs = choicesPanelHtml(character, bastion, owner, l);

    // Assert
    expect(gm).toContain(`${T}.heldWaiting`);
    expect(gm).toContain(`${M}.events.names.attack`);
    expect(gm).toContain('data-ib-choice="apply"');
    expect(theirs).toBe("");
  });

  it("says when Inner Peace waits for the next event", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "innerPeace", true);

    // Act / Assert
    expect(choicesPanelHtml(character, bastion, deps, l)).toContain(
      `${T}.peace`,
    );
  });

  it("shows nothing when nothing waits", async () => {
    const { character, bastion, deps } = await setup();

    expect(choicesPanelHtml(character, bastion, deps, l)).toBe("");
  });

  it("wires the buttons to the GM's client", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "eventChoices", {
      a: { id: "a", kind: "aid", turn: 1 },
    });
    let click = (): void => undefined;
    const button = {
      dataset: { ibChoice: "decline", ibChoiceId: "a" },
      disabled: false,
      addEventListener: (_t: string, fn: () => void) => {
        click = fn;
      },
      closest: () => null,
    };
    const panel = { querySelectorAll: () => [button] };

    // Act
    wireChoicesPanel(panel as never, character, deps);
    click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(deps.askGm).toHaveBeenCalledWith(
      "eventAnswer",
      expect.objectContaining({ choiceId: "a" }),
    );
  });
});
