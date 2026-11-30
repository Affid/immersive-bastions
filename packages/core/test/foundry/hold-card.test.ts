import { describe, expect, it, vi } from "vitest";
import {
  addHoldButtons,
  HOLD_ACTION,
  holdCardData,
  type HoldCardDeps,
} from "../../src/foundry/hold-card.ts";
import type {
  ChatMessageDocument,
  FacilityItem,
} from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

type Click = () => void;

/** Just enough of a card's HTML for the buttons. */
function fakeHtml() {
  const clicks: Record<string, Click> = {};
  const buttons: { action: string; disabled: boolean }[] = [];
  let removed = false;
  const container = {
    insertAdjacentHTML: (_where: string, markup: string) => {
      for (const match of markup.matchAll(/data-ib-action="([a-z]+)"/g))
        buttons.push({ action: match[1] ?? "", disabled: false });
    },
    querySelectorAll: () =>
      buttons.map((b) => ({
        dataset: { ibAction: b.action },
        set disabled(value: boolean) {
          b.disabled = value;
        },
        addEventListener: (_type: string, fn: Click) => {
          clicks[b.action] = fn;
        },
      })),
    querySelector: () => ({
      remove: () => {
        removed = true;
      },
    }),
  };
  const html = { querySelector: () => container } as unknown as HTMLElement;
  return { html, clicks, buttons, removed: () => removed };
}

function message(flags: object, isGM = true): ChatMessageDocument {
  return {
    author: { isGM },
    getFlag: (_s: string, key: string) =>
      (flags as Record<string, unknown>)[key],
  } as unknown as ChatMessageDocument;
}

function deps(changes: Partial<HoldCardDeps> = {}): HoldCardDeps {
  return {
    port: fakeWorld().port,
    isGM: () => true,
    askGm: vi.fn(() => Promise.resolve({ ok: true as const, value: "reset" })),
    onError: vi.fn(),
    tell: () => true,
    ...changes,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const FLAGS = { actorUuid: "Actor.h", facilityId: "f1" };

describe("holdCardData", () => {
  it("whispers the GMs a card naming the room and the price", () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world);
    const data = holdCardData(
      facility as unknown as FacilityItem,
      { reason: "changed", costGp: 50, at: 1 },
      world.port,
      ["gm1"],
    ) as { whisper: string[]; content: string; flags: object };
    expect(data.whisper).toEqual(["gm1"]);
    expect(data.content).toContain("holds.changed");
    expect(data.flags).toEqual({
      "immersive-bastions": {
        card: "hold",
        actorUuid: facility.parent?.uuid,
        facilityId: facility.id,
      },
    });
  });
});

describe("holdCardData for an unlisted item (M6 part 4)", () => {
  it("names the held item, escaped, or its uuid when unreadable", () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world);
    world.documents.set("Item.w", { name: "<b>Widget</b>" });
    const named = holdCardData(
      facility as unknown as FacilityItem,
      { reason: "unlisted", costGp: 5, at: 1, craftItem: "Item.w" },
      world.port,
      ["gm1"],
    ) as { content: string };
    expect(named.content).toContain("&lt;b&gt;Widget");
    expect(named.content).not.toContain("<b>Widget");
    const unread = holdCardData(
      facility as unknown as FacilityItem,
      { reason: "unlisted", costGp: 5, at: 1, craftItem: "Item.gone" },
      world.port,
      ["gm1"],
    ) as { content: string };
    expect(unread.content).toContain("Item.gone");
  });
});

describe("addHoldButtons", () => {
  it("adds Accept and Reset for a GM, which ask the GM's client", async () => {
    const view = fakeHtml();
    const d = deps();
    addHoldButtons(message(FLAGS), view.html, d);
    expect(view.buttons.map((b) => b.action)).toEqual(["accept", "reset"]);
    view.clicks.reset?.();
    await flush();
    expect(d.askGm).toHaveBeenCalledWith(HOLD_ACTION, {
      characterUuid: "Actor.h",
      facilityId: "f1",
      how: "reset",
    });
    expect(view.removed()).toBe(true);
  });

  it("lets the button be pressed again when it didn't go through", async () => {
    const view = fakeHtml();
    addHoldButtons(message(FLAGS), view.html, deps({ tell: () => false }));
    view.clicks.accept?.();
    await flush();
    expect(view.buttons[0]?.disabled).toBe(false);
    expect(view.removed()).toBe(false);
  });

  it("reports a failed request", async () => {
    const view = fakeHtml();
    const onError = vi.fn();
    const askGm = (): Promise<never> => Promise.reject(new Error("x"));
    addHoldButtons(message(FLAGS), view.html, deps({ askGm, onError }));
    view.clicks.accept?.();
    await flush();
    expect(onError).toHaveBeenCalled();
  });

  it.each([
    ["a player", message(FLAGS), { isGM: () => false }],
    ["a card a player wrote", message(FLAGS, false), {}],
    ["a card without its room", message({ actorUuid: "Actor.h" }), {}],
  ])("adds nothing for %s", (_label, card, changes) => {
    const view = fakeHtml();
    addHoldButtons(card, view.html, deps(changes));
    expect(view.buttons).toEqual([]);
  });
});
