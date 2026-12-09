import { describe, expect, it, vi } from "vitest";
import {
  INQUISITIVE_AGENCY,
  LYRANDAR_HELM,
  MANIFEST_ZONE,
  ORIEN_HELM,
} from "../../src/domain/khorvaire-rooms.ts";
import type { ResearchNote } from "../../src/domain/research.ts";
import { readTurnRecord } from "../../src/foundry/flags.ts";
import { recordAction, type RecordDeps } from "../../src/foundry/gm-record.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { noteContent } from "../../src/foundry/outcome-ask.ts";
import {
  installOrderHooks,
  type OrderActivity,
} from "../../src/foundry/orders.ts";
import { queueOrder, type QueueDeps } from "../../src/foundry/queue-order.ts";
import {
  installResearchAsk,
  type OutcomeAsk,
} from "../../src/foundry/research-ask.ts";
import { orderRecordOf } from "../../src/foundry/room-store.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  closeBastionTurn,
  markOrdersTurn,
  type TurnDeps,
} from "../../src/foundry/turn-engine.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { readPlan } from "../../src/foundry/week-plan-store.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
  type FakeActor,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: never[]) => unknown;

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

const travelling = { value: 0, max: 7, order: "empower" };

/** A character with a helm, its bastion and the GM's turn work. */
async function bastionWithHelm(helm = LYRANDAR_HELM, progress: object = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: helm,
    progress: { value: 0, max: null, order: "", paid: false, ...progress },
  });
  facility.name = "Helm";
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  return { world, character, helm: facility, bastion };
}

function turnDeps(world: FakeWorld): TurnDeps {
  return {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => true,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => ["gm1"],
  };
}

describe("the travel mark on the GM's client", () => {
  it("is read from the stored record, and false when absent or forged", async () => {
    // Arrange
    const { bastion } = await bastionWithHelm();

    // Act
    const none = readTurnRecord(bastion).travel;
    await bastion.setFlag(M, "turnRecord", { mode: "orders", travel: true });
    const marked = readTurnRecord(bastion).travel;
    await bastion.setFlag(M, "turnRecord", { mode: "orders", travel: "yes" });
    const forged = readTurnRecord(bastion).travel;

    // Assert
    expect([none, marked, forged]).toEqual([false, true, false]);
  });

  it("is set with the Orders turn when a Travel is recorded", async () => {
    const { bastion } = await bastionWithHelm();

    await markOrdersTurn(bastion, true);

    expect(readTurnRecord(bastion)).toMatchObject({
      mode: "orders",
      travel: true,
    });
  });

  it("rolls the turn's Bastion Event at its end, once, then clears", async () => {
    // Arrange: no automatic Maintain, which would roll the next turn's
    const { world, character, bastion } = await bastionWithHelm();
    const deps = {
      ...turnDeps(world),
      settings: () => ({ ...DEFAULT_SETTINGS, autoMaintain: false }),
    };
    await markOrdersTurn(bastion, true);

    // Act
    await closeBastionTurn(character, deps);
    const next = readTurnRecord(bastion);
    await closeBastionTurn(character, deps);

    // Assert
    expect(deps.rollEvent).toHaveBeenCalledOnce();
    expect(next).toMatchObject({ mode: "undecided", travel: false });
  });

  it("rolls nothing more when the lock already rolled it", async () => {
    const { world, character, bastion } = await bastionWithHelm();
    const deps = turnDeps(world);
    await bastion.setFlag(M, "turnRecord", {
      mode: "orders",
      eventRolled: true,
      travel: true,
    });

    await closeBastionTurn(character, deps);

    expect(deps.rollEvent).not.toHaveBeenCalled();
  });
});

/** The GM's client recording the room's issued order. */
async function recordOrder(
  world: FakeWorld,
  character: FakeActor,
  facility: FakeItem,
  order: string,
): Promise<GmAnswer> {
  const card = Object.assign(
    new FakeItem({
      name: "card",
      type: "bastionOrder",
      system: { order, costs: { gold: 0, days: 7 } },
    }),
    { speaker: { actor: character.id }, author: { id: "player1" } },
  );
  const deps: RecordDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    messages: () => [card],
    isGM: () => true,
    canManage: () => true,
    onError: vi.fn(),
    gmIds: () => ["gm1"],
    gm: memoryGmState(),
    lookups: {
      craftCost: () => Promise.resolve({ gold: 0, days: 7 }),
      livestockWorth: () => Promise.resolve(0),
      facilitySizes: () => [],
      orderDays: () => undefined,
    },
    categoryOf: () => undefined,
    userOwns: () => true,
    message: (id) => (id === card.id ? card : undefined),
  };
  const payload = {
    characterUuid: character.uuid,
    facilityId: facility.id,
    messageId: card.id,
    buyBaseItem: false,
    replay: false,
  };
  const prepared = recordAction(deps)(payload, { id: "player1", isGM: false });
  return "run" in prepared ? prepared.run() : prepared;
}

describe("recording a helm's Travel", () => {
  it("marks the turn and keeps the destination in the order record", async () => {
    // Arrange
    const ctx = await bastionWithHelm(ORIEN_HELM, travelling);
    const note = { kind: "travel", destination: "Wroat" };
    await ctx.helm.setFlag(M, "researchNote", note);

    // Act
    const answer = await recordOrder(
      ctx.world,
      ctx.character,
      ctx.helm,
      "empower",
    );

    // Assert
    expect(answer.ok).toBe(true);
    expect(readTurnRecord(ctx.bastion)).toMatchObject({
      mode: "orders",
      travel: true,
    });
    expect(orderRecordOf(ctx.bastion, ctx.helm.id)?.note).toEqual(note);
  });

  it("leaves the mark off for another room's Empower", async () => {
    const ctx = await bastionWithHelm();
    const zone = room(ctx.character, MANIFEST_ZONE, travelling);
    await zone.setFlag(M, "plane", "fernia");

    await recordOrder(ctx.world, ctx.character, zone, "empower");

    expect(readTurnRecord(ctx.bastion)).toMatchObject({
      mode: "orders",
      travel: false,
    });
  });
});

describe("recording the order of a room settling after a move", () => {
  const research = { value: 0, max: 7, order: "research" };
  const settlingOf = (bastion: FakeActor, id: string): unknown =>
    bastion.getFlag(M, `orderRecords.${id}.settling`);

  it("marks the record of an unsettled Agency's Research as settling", async () => {
    // Arrange
    const ctx = await bastionWithHelm();
    const agency = room(ctx.character, INQUISITIVE_AGENCY, research);
    await agency.setFlag(M, "unsettled", true);

    // Act
    await recordOrder(ctx.world, ctx.character, agency, "research");

    // Assert
    expect(settlingOf(ctx.bastion, agency.id)).toBe(true);
  });

  it("doesn't for a settled room, or for another order of an unsettled one", async () => {
    // Arrange
    const ctx = await bastionWithHelm();
    const agency = room(ctx.character, INQUISITIVE_AGENCY, research);
    const zone = room(ctx.character, MANIFEST_ZONE, {
      value: 0,
      max: 20,
      order: "enlarge",
    });
    await zone.setFlag(M, "unsettled", true);

    // Act
    await recordOrder(ctx.world, ctx.character, agency, "research");
    await recordOrder(ctx.world, ctx.character, zone, "enlarge");

    // Assert
    expect(settlingOf(ctx.bastion, agency.id)).toBeUndefined();
    expect(settlingOf(ctx.bastion, zone.id)).toBeUndefined();
  });
});

/** The order hooks of a player's client, and a use of a room's order. */
function orderHooks(world: FakeWorld, item: FakeItem) {
  const listeners = new Map<string, Listener>();
  installOrderHooks(
    {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, fn);
        return 1;
      },
    },
    {
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      messages: () => [],
      categoryOf: () => undefined,
      onError: vi.fn(),
      isGM: () => false,
      canManage: () => true,
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      gmOnline: () => true,
    },
  );
  const pre = listeners.get("dnd5e.preUseActivity") as (
    a: OrderActivity,
  ) => unknown;
  return (order: string): unknown => pre({ type: "order", order, item });
}

describe("orders refused while the bastion travels", () => {
  it("refuses the Agency's Research and the Zone's Empower while a helm's Travel runs", async () => {
    // Arrange
    const ctx = await bastionWithHelm(LYRANDAR_HELM, travelling);
    const agency = room(ctx.character, INQUISITIVE_AGENCY);
    const zone = room(ctx.character, MANIFEST_ZONE);
    await zone.setFlag(M, "plane", "irian");

    // Act
    const research = orderHooks(ctx.world, agency)("research");
    const empower = orderHooks(ctx.world, zone)("empower");

    // Assert
    expect([research, empower]).toEqual([false, false]);
    expect(ctx.world.notices.map((n) => n.message)).toEqual([
      `${M}.orders.veto.travelling {"facility":"${INQUISITIVE_AGENCY}","count":"0","max":"0"}`,
      `${M}.orders.veto.travelling {"facility":"${MANIFEST_ZONE}","count":"0","max":"0"}`,
    ]);
  });

  it("lets their other orders and other rooms' orders through", async () => {
    // Arrange
    const ctx = await bastionWithHelm(LYRANDAR_HELM, travelling);
    const agency = room(ctx.character, INQUISITIVE_AGENCY);
    const library = room(ctx.character, "library");

    // Act
    const enlarge = orderHooks(ctx.world, agency)("enlarge");
    const research = orderHooks(ctx.world, library)("research");

    // Assert
    expect([enlarge, research]).toEqual([undefined, undefined]);
  });

  it("lets them through once no helm runs its Travel", async () => {
    // Arrange: an idle helm, and one with the book's order but no days
    const ctx = await bastionWithHelm(LYRANDAR_HELM);
    room(ctx.character, ORIEN_HELM, { order: "empower", max: null });
    const agency = room(ctx.character, INQUISITIVE_AGENCY);

    // Act
    const research = orderHooks(ctx.world, agency)("research");

    // Assert
    expect(research).toBeUndefined();
    expect(ctx.world.notices).toEqual([]);
  });
});

/** The question hook, with a dialog answering `note`. */
function researchAsk(world: FakeWorld, facility: FakeItem, order: string) {
  const listeners: Listener[] = [];
  const use = vi.fn(() => Promise.resolve({}));
  const activity = { id: "act1", type: "order", order, item: facility };
  facility.system.activities = { get: () => ({ ...activity, use }) };
  const askNote = vi.fn(() =>
    Promise.resolve<ResearchNote>({ kind: "travel", destination: "Sharn" }),
  );
  const outcomeAsk = (): Promise<OutcomeAsk> =>
    Promise.resolve({ askNote } as unknown as OutcomeAsk);
  installResearchAsk(
    {
      on: (_hook, fn) => {
        listeners.push(fn);
        return 1;
      },
    },
    { port: world.port, onError: vi.fn(), outcomeAsk },
  );
  const fire = (): unknown =>
    (listeners[0] as (...a: unknown[]) => unknown)(activity, {}, undefined);
  return { askNote, use, fire };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the question when a helm's Travel is issued", () => {
  it("asks the destination and issues Travel for a bastion turn with it", async () => {
    // Arrange
    const ctx = await bastionWithHelm(LYRANDAR_HELM);
    const ask = researchAsk(ctx.world, ctx.helm, "empower");

    // Act
    const result = ask.fire();
    await flush();

    // Assert
    expect(result).toBe(false);
    expect(ask.askNote).toHaveBeenCalledWith(
      { room: "Helm", kinds: ["travel"] },
      ctx.world.port,
    );
    expect(ctx.helm.getFlag(M, "researchNote")).toEqual({
      kind: "travel",
      destination: "Sharn",
    });
    expect(ask.use).toHaveBeenCalledWith(
      { costs: { days: 7, gold: 0 } },
      { configure: false },
      {},
    );
  });

  it("asks an unsettled Agency nothing: its Research settles it", async () => {
    // Arrange
    const ctx = await bastionWithHelm();
    const agency = room(ctx.character, INQUISITIVE_AGENCY);
    await agency.setFlag(M, "unsettled", true);
    const ask = researchAsk(ctx.world, agency, "research");

    // Act
    const result = ask.fire();
    await flush();

    // Assert
    expect(result).toBeUndefined();
    expect(ask.askNote).not.toHaveBeenCalled();
  });
});

describe("the destination's dialog", () => {
  it("asks where the bastion heads, in its own words", () => {
    // Act
    const html = noteContent(
      { room: "Helm", kinds: ["travel"] },
      fakeWorld().port,
    );

    // Assert
    expect(html).toContain(`${M}.research.travel.intro`);
    expect(html).toContain('name="destination"');
    expect(html).toContain("required");
  });
});

/** dnd5e's order dialog for a queued order: always the turn's days. */
class TurnDialog {
  static opened = 0;
  _prepareFooterContext(context: object): Promise<object> {
    return Promise.resolve(context);
  }
  static create(_activity: unknown, config: object): Promise<object> {
    TurnDialog.opened += 1;
    return Promise.resolve({ ...config, costs: { days: 7, gold: 0 } });
  }
}

async function queueAt(kind: string, order: string, unsettled = false) {
  TurnDialog.opened = 0;
  const ctx = await bastionWithHelm();
  const facility =
    kind === LYRANDAR_HELM ? ctx.helm : room(ctx.character, kind);
  if (unsettled) await facility.setFlag(M, "unsettled", true);
  const activity = {
    id: "order00000000000",
    type: "order",
    order,
    metadata: { usage: { dialog: TurnDialog } },
  };
  facility.system.activities = new Map([[activity.id, activity]]);
  const askNote = vi.fn(() =>
    Promise.resolve<ResearchNote>({ kind: "travel", destination: "Sharn" }),
  );
  const deps: QueueDeps = {
    port: ctx.world.port,
    serial: createSerializer(),
    canManage: () => true,
    settings: () => DEFAULT_SETTINGS,
    categoryOf: () => undefined,
    outcomeAsk: () => Promise.resolve({ askNote } as unknown as OutcomeAsk),
  };
  const real = facility as unknown as FacilityItem;
  const outcome = await queueOrder(ctx.character, real, activity.id, deps);
  const [entry] = readPlan(ctx.character).plan[facility.id]?.queue ?? [];
  return { outcome, entry, askNote };
}

describe("queueing Travel and a settling order", () => {
  it("asks a queued Travel's destination and names it", async () => {
    // Act
    const { outcome, entry, askNote } = await queueAt(LYRANDAR_HELM, "empower");

    // Assert
    expect(outcome).toBe("queued");
    expect(askNote).toHaveBeenCalledOnce();
    expect(TurnDialog.opened).toBe(0);
    expect(entry?.note).toEqual({ kind: "travel", destination: "Sharn" });
    expect(entry?.label).toContain("Sharn");
  });

  it("queues an unsettled Agency's Research without the question", async () => {
    // Act
    const { outcome, entry, askNote } = await queueAt(
      INQUISITIVE_AGENCY,
      "research",
      true,
    );

    // Assert
    expect(outcome).toBe("queued");
    expect(askNote).not.toHaveBeenCalled();
    expect(TurnDialog.opened).toBe(1);
    expect(entry?.note).toBeUndefined();
  });
});
