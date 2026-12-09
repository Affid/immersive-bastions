import { describe, expect, it, vi } from "vitest";
import {
  INQUISITIVE_AGENCY,
  LYRANDAR_HELM,
  MANIFEST_ZONE,
  NAVIGATORS_HELM,
} from "../../src/domain/khorvaire-rooms.ts";
import { recordFor } from "../../src/domain/order-record.ts";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import { applyAttack } from "../../src/foundry/attack.ts";
import { readTurnRecord } from "../../src/foundry/flags.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import type { OrderChangeDeps } from "../../src/foundry/order-cancel-run.ts";
import { changeOrder } from "../../src/foundry/order-change-chunk.ts";
import { orderKit } from "../../src/foundry/order-change-wiring.ts";
import { outcomeDone } from "../../src/foundry/outcome-done.ts";
import { dropRite } from "../../src/foundry/rite-grant.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { travelDone } from "../../src/foundry/travel-done.ts";
import type { TurnDeps } from "../../src/foundry/turn-engine.ts";
import { panelState, turnPanelHtml } from "../../src/foundry/turn-panel.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
  type FakeItem,
} from "../fakes.ts";

const M = "immersive-bastions";
const OWNER: Caller = { id: "player1", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };
const TRAVEL = { value: 0, max: 7, order: "empower", paid: false };

/** A book room made by hand, as the book's item would be. */
function room(character: FakeActor, kind: string, progress: object = {}) {
  return character.addItem({
    name: kind,
    type: "facility",
    system: {
      type: { value: "special", subtype: "" },
      identifier: kind,
      progress: { value: 0, max: null, order: "", paid: false, ...progress },
      craft: { item: null, quantity: 1 },
      disabled: false,
    },
  });
}

/** The GM's record of a running Travel, issued in turn 0. */
async function recordTravel(
  bastion: FakeActor,
  helm: FakeItem,
  destination?: string,
) {
  const record = recordFor(
    {
      order: "empower",
      days: 7,
      craftItem: null,
      quantity: 1,
      buildingSize: null,
      size: "cramped",
      special: true,
      trade: null,
    },
    {
      entryId: null,
      costGp: 0,
      recruit: null,
      note: destination ? { kind: "travel", destination } : null,
      issuedAt: 1,
      by: "player1",
      turn: 0,
    },
  );
  await bastion.setFlag(M, `orderRecords.${helm.id}`, record);
}

/** A character whose helm travels, with its bastion. */
async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: LYRANDAR_HELM,
    progress: TRAVEL,
  });
  facility.name = "Lyrandar Helm";
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "turnRecord", {
    mode: "orders",
    eventRolled: false,
    idleTurns: 0,
    travel: true,
  });
  return { world, character, helm: facility, bastion };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

function changeDeps(ctx: Ctx): OrderChangeDeps {
  return {
    port: ctx.world.port,
    settings: () => DEFAULT_SETTINGS,
    gm: memoryGmState(),
    messages: () => [],
    kit: orderKit,
    dropRite,
    serial: createSerializer(),
    rollEvent: vi.fn(() => Promise.resolve()),
    onError: vi.fn(),
    userOwns: (userId) => userId === OWNER.id,
  };
}

const ask = (ctx: Ctx, deps: OrderChangeDeps, raw: object, caller = OWNER) =>
  changeOrder({ characterUuid: ctx.character.uuid, ...raw }, caller, deps);

describe("a GM's lock of a Travel", () => {
  it("rolls its Bastion Event once, however often it locks", async () => {
    // Arrange
    const ctx = await setup();
    await recordTravel(ctx.bastion, ctx.helm);
    const deps = changeDeps(ctx);

    // Act
    const first = await ask(ctx, deps, { how: "lock" }, GM);
    const second = await ask(ctx, deps, { how: "lock" }, GM);

    // Assert
    expect(first).toEqual({ ok: true, value: { count: 1, maintain: false } });
    expect(second).toEqual({ ok: true, value: { count: 0, maintain: false } });
    expect(readTurnRecord(ctx.bastion)).toMatchObject({
      eventRolled: true,
      travel: true,
    });
    expect(deps.rollEvent).toHaveBeenCalledOnce();
  });
});

describe("cancelling a Travel", () => {
  it("clears the turn's travel mark, so no event rolls for it", async () => {
    // Arrange
    const ctx = await setup();
    await recordTravel(ctx.bastion, ctx.helm, "Sharn");
    const deps = changeDeps(ctx);

    // Act
    const answer = await ask(ctx, deps, {
      how: "cancel",
      facilityId: ctx.helm.id,
    });

    // Assert
    expect(answer.ok).toBe(true);
    expect(readTurnRecord(ctx.bastion)).toMatchObject({
      mode: "undecided",
      travel: false,
    });
  });

  it("keeps the mark while another helm's Travel stays", async () => {
    // Arrange
    const ctx = await setup();
    const second = room(ctx.character, NAVIGATORS_HELM, TRAVEL);
    await recordTravel(ctx.bastion, ctx.helm);
    await recordTravel(ctx.bastion, second);
    const deps = changeDeps(ctx);

    // Act
    await ask(ctx, deps, { how: "cancel", facilityId: ctx.helm.id });

    // Assert
    expect(readTurnRecord(ctx.bastion)).toMatchObject({
      mode: "orders",
      travel: true,
    });
  });
});

/** Outcome deps on the active GM's client. */
const outcomeDeps = (ctx: Ctx) => ({
  port: ctx.world.port,
  recipients: () => ["player1", "gm1"],
  gm: memoryGmState(),
  turnOf: () => 0,
  journals: { get: () => undefined, create: vi.fn() },
  drawImplement: () => Promise.resolve(undefined),
});

const cardText = (ctx: Ctx): string => JSON.stringify(ctx.world.messages);

describe("the end of a Travel", () => {
  it("marks the bastion's Agency and Zone to settle, with a card", async () => {
    // Arrange
    const ctx = await setup();
    const agency = room(ctx.character, INQUISITIVE_AGENCY);
    const zone = room(ctx.character, MANIFEST_ZONE);
    const library = room(ctx.character, "library");
    await recordTravel(ctx.bastion, ctx.helm, "Sharn");

    // Act
    await travelDone(ctx.helm as unknown as FacilityItem, outcomeDeps(ctx));

    // Assert
    expect(agency.getFlag(M, "unsettled")).toBe(true);
    expect(zone.getFlag(M, "unsettled")).toBe(true);
    expect(library.getFlag(M, "unsettled")).toBeUndefined();
    expect(ctx.world.messages).toHaveLength(1);
    const text = cardText(ctx);
    expect(text).toContain(`${M}.travel.card.arrived`);
    expect(text).toContain("Sharn");
    expect(text).toContain(`${M}.travel.card.unsettled`);
    expect(text).toContain(`${INQUISITIVE_AGENCY}, ${MANIFEST_ZONE}`);
  });

  it("says the journey ended when no destination was kept, and nothing to settle", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    await outcomeDone(
      ctx.helm as unknown as FacilityItem,
      "travel",
      outcomeDeps(ctx),
    );

    // Assert
    const text = cardText(ctx);
    expect(text).toContain(`${M}.travel.card.ended`);
    expect(text).not.toContain(`${M}.travel.card.unsettled`);
  });

  it("does nothing for a helm no character owns", async () => {
    const ctx = await setup();
    const orphan = Object.assign(Object.create(ctx.helm) as object, {
      parent: null,
    }) as FacilityItem;

    await travelDone(orphan, outcomeDeps(ctx));

    expect(ctx.world.messages).toHaveLength(0);
  });
});

describe("walls of a bastion that travels", () => {
  /** A Barrack of two defenders, and a helm when `mobile`. */
  async function attacked(mobile: boolean) {
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "barrack", {
      defenders: { value: ["Actor.d1", "Actor.d2"], max: 12 },
    });
    if (mobile) room(character, LYRANDAR_HELM);
    const bastion = await ensureStorage(world, character);
    return applyAttack(character, bastion, world.port, true);
  }

  it("are ignored by an attack: no die comes off for them", async () => {
    // Act
    const still = await attacked(false);
    const moving = await attacked(true);

    // Assert
    expect(still.join("\n")).toContain('"dice":"4d6"');
    expect(moving.join("\n")).toContain('"dice":"6d6"');
  });

  it("give way to a line on the Overview's card, for the GM", async () => {
    // Arrange
    const ctx = await setup();
    const deps = {
      port: ctx.world.port,
      settings: () => DEFAULT_SETTINGS,
      gm: memoryGmState(),
      isGM: () => true,
      canManage: () => true,
    } as unknown as TurnDeps;
    const l = (key: string) => key;
    await recordTravel(ctx.bastion, ctx.helm, "Sharn");

    // Act
    const state = panelState(ctx.character, ctx.bastion, deps);
    const html = turnPanelHtml(state, l);
    const still = turnPanelHtml(
      {
        ...state,
        mobile: false,
        presence: PRESENT,
      },
      l,
    );

    // Assert
    expect(state.travel).toBe("Sharn");
    expect(html).toContain(`${M}.panel.travelling`);
    expect(state.mobile).toBe(true);
    expect(html).toContain(`${M}.panel.wallsMobile`);
    expect(html).not.toContain("data-ib-walled");
    expect(still).toContain("data-ib-walled");
  });
});
