import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import {
  cardButtons,
  installChatCards,
  lockedCardData,
  type ChatDeps,
} from "../../src/foundry/chat.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type {
  ChatMessageDocument,
  FacilityItem,
} from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: never[]) => unknown;

const entry = createEntry({
  id: "e1",
  facilityId: "f",
  source: "order",
  order: "craft",
  amountGp: 200,
  status: "locked",
  createdAt: 1,
});

describe("lockedCardData", () => {
  it("escapes the facility's name and links the card to its entry", () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    facility.name = "<b>Forge</b>";

    // Act
    const data = lockedCardData(
      facility as unknown as FacilityItem,
      { items: [{ uuid: "x", quantity: 2 }], ledgerId: "e1", completedAt: 5 },
      entry,
      { port: world.port },
    ) as { content: string; flags: Record<string, Record<string, unknown>> };

    // Assert
    expect(data.content).toContain("&lt;b&gt;Forge&lt;/b&gt;");
    expect(data.content).not.toContain("<b>Forge</b>");
    expect(data.flags[M]).toEqual({
      card: "locked",
      ledgerId: "e1",
      actorUuid: character.uuid,
    });
  });
});

describe("cards of changed ledger entries", () => {
  function setup() {
    const world = fakeWorld();
    const listeners = new Map<string, Listener>();
    const message = (ledgerId: string) =>
      ({
        getFlag: (_s: string, k: string) =>
          k === "ledgerId" ? ledgerId : undefined,
      }) as unknown as ChatMessageDocument;
    const messages = [message("e1"), message("e2")];
    const deps: ChatDeps = {
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      messages: () => messages,
      onError: vi.fn(),
      isGM: () => true,
      canManage: () => true,
      rerender: vi.fn(),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    };
    installChatCards({ on: (hook, fn) => (listeners.set(hook, fn), 1) }, deps);
    const update = (changes: unknown) => {
      (listeners.get("updateActor") as (a: unknown, c: unknown) => void)(
        {},
        changes,
      );
    };
    return { deps, messages, update };
  }

  it("are drawn again when their entry changes", () => {
    const { deps, messages, update } = setup();

    update({ flags: { [M]: { ledger: { e2: { status: "paid" } } } } });

    expect(deps.rerender).toHaveBeenCalledOnce();
    expect(deps.rerender).toHaveBeenCalledWith(messages[1]);
  });

  it("are drawn again when the event choice they offer changes", () => {
    // Arrange
    const { deps, messages, update } = setup();
    const choiceCard = {
      getFlag: (_s: string, k: string) => (k === "choiceId" ? "c7" : undefined),
    } as unknown as ChatMessageDocument;
    messages.push(choiceCard);

    // Act
    update({ flags: { [M]: { eventChoices: { c7: null } } } });

    // Assert
    expect(deps.rerender).toHaveBeenCalledOnce();
    expect(deps.rerender).toHaveBeenCalledWith(choiceCard);
  });

  it("are left alone by other actor updates", () => {
    const { deps, update } = setup();

    update({ name: "Renamed" });
    update({ flags: { other: { ledger: { e1: {} } } } });

    expect(deps.rerender).not.toHaveBeenCalled();
  });
});

describe("cardButtons", () => {
  const upkeep = createEntry({
    id: "u1",
    facilityId: "f",
    source: "upkeep",
    amountGp: 120,
    status: "awaiting",
    createdAt: 1,
  });

  function deps(gm: boolean): ChatDeps {
    const world = fakeWorld();
    return {
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      messages: () => [],
      onError: vi.fn(),
      isGM: () => gm,
      canManage: () => true,
      rerender: vi.fn(),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    };
  }

  it("offers the GM to pay, keep the army (waive) or disband it on an upkeep card", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    const actions = cardButtons(upkeep, character, "upkeep", deps(true)).map(
      (b) => b.action,
    );

    expect(actions).toEqual(["pay", "waive", "disband"]);
  });

  it("offers the owner only to pay", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    const actions = cardButtons(upkeep, character, "upkeep", deps(false)).map(
      (b) => b.action,
    );

    expect(actions).toEqual(["pay"]);
  });

  it("offers no disband on other cards", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    const actions = cardButtons(entry, character, "awaiting", deps(true)).map(
      (b) => b.action,
    );

    expect(actions).toEqual(["pay", "waive"]);
  });
});

describe("an event held for the GMs", () => {
  it("gets its choice's buttons, as an event's card does", () => {
    // Arrange
    const world = fakeWorld();
    const listeners = new Map<string, Listener>();
    const choices = vi.fn();
    const deps: ChatDeps = {
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      messages: () => [],
      onError: vi.fn(),
      isGM: () => true,
      canManage: () => true,
      rerender: vi.fn(),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      choices,
    };
    installChatCards({ on: (hook, fn) => (listeners.set(hook, fn), 1) }, deps);
    const flags: Record<string, string> = { card: "held", choiceId: "h" };
    const message = {
      author: { isGM: true },
      speaker: {},
      getFlag: (_s: string, k: string) => flags[k],
    } as unknown as ChatMessageDocument;
    const container = {};
    const html = { querySelector: () => container };

    // Act
    (
      listeners.get("renderChatMessageHTML") as (m: unknown, h: unknown) => void
    )(message, html);

    // Assert
    expect(choices).toHaveBeenCalledWith(container, message, undefined);
  });
});

describe("a cancelled order's card (PLAN-PLAY-FIXES.md 6)", () => {
  function renderOrder(flags: Record<string, unknown>) {
    const listeners = new Map<string, (m: unknown, h: unknown) => void>();
    const world = fakeWorld();
    installChatCards(
      { on: (hook, fn) => (listeners.set(hook, fn as never), 1) },
      {
        port: world.port,
        settings: () => DEFAULT_SETTINGS,
        messages: () => [],
        isGM: () => false,
        canManage: () => true,
        rerender: vi.fn(),
        askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
        onError: vi.fn(),
      },
    );
    const added: string[] = [];
    const card = {
      insertAdjacentHTML: (_where: string, html: string) => added.push(html),
    };
    const message = {
      type: "bastionOrder",
      speaker: {},
      getFlag: (_s: string, k: string) => flags[k],
    };
    const html = { querySelector: () => card, querySelectorAll: () => [] };
    listeners.get("dnd5e.renderChatMessage")?.(message, html);
    return added;
  }

  it("shows the line the GM's client wrote, escaped", () => {
    expect(renderOrder({ cancelled: "Cancelled by <b>Arin</b>." })).toEqual([
      "<p><strong>Cancelled by &lt;b&gt;Arin&lt;/b&gt;.</strong></p>",
    ]);
  });

  it("shows nothing on a card that wasn't cancelled", () => {
    expect(renderOrder({})).toEqual([]);
    expect(renderOrder({ cancelled: { gm: true } })).toEqual([]);
  });
});
