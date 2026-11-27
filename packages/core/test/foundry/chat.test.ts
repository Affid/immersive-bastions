import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import {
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

  it("are left alone by other actor updates", () => {
    const { deps, update } = setup();

    update({ name: "Renamed" });
    update({ flags: { other: { ledger: { e1: {} } } } });

    expect(deps.rerender).not.toHaveBeenCalled();
  });
});
