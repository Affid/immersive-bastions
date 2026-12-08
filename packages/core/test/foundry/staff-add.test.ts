import { describe, expect, it } from "vitest";
import { PRESENT, type Presence } from "../../src/domain/turn-mode.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { addStaff, type StaffAddDeps } from "../../src/foundry/staff-add.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER: Caller = { id: "player1", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };
const AWAY: Presence = {
  away: true,
  canCommunicate: false,
  outOfCommission: false,
};

async function setUp() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    hirelings: { value: [], max: 1 },
  });
  const bastion = await ensureStorage(world, character);
  const warRoom = character.addItem({
    name: "War Room",
    type: "facility",
    system: {
      type: { value: "special", subtype: "warRoom" },
      hirelings: { value: [], max: 10 },
    },
  });
  const state: { presence: Presence } = { presence: PRESENT };
  const deps: StaffAddDeps = {
    port: world.port,
    presence: () => state.presence,
  };
  const owned = { character, bastion };
  return { world, character, smithy: facility, warRoom, state, deps, owned };
}

const hirelings = (item: { system: Record<string, unknown> }): string[] =>
  (item.system.hirelings as { value: string[] }).value;

describe("addStaff: Hire", () => {
  it("hires a hireling for a free place, named and owned as auto-staffing does", async () => {
    // Arrange
    const s = await setUp();

    // Act
    const answer = await addStaff(
      s.owned,
      { characterUuid: s.character.uuid, roomId: s.smithy.id },
      PLAYER,
      s.deps,
    );

    // Assert
    expect(answer).toEqual({ ok: true, value: "hired" });
    const hired = s.world.actors.find((a) => a.getFlag(M, "role"));
    expect(hired).toBeInstanceOf(FakeActor);
    expect(hirelings(s.smithy)).toEqual([hired?.uuid]);
    expect(hired?.name).toContain("immersive-bastions.staff.hirelingName");
    expect(hired?.getFlag(M, "ownerUuid")).toBe(s.character.uuid);
    expect(hired?.ownership).toEqual(s.character.ownership);
  });

  it("refuses a full facility, the War Room and a facility that's gone", async () => {
    const s = await setUp();
    const ask = (roomId: string) =>
      addStaff(s.owned, { roomId }, PLAYER, s.deps);
    await ask(s.smithy.id);

    const answers = [
      await ask(s.smithy.id),
      await ask(s.warRoom.id),
      await ask("nowhere"),
    ];

    expect(answers.map((a) => a.ok && a.value)).toEqual([
      "full",
      "fixed",
      "gone",
    ]);
    expect(hirelings(s.smithy)).toHaveLength(1);
  });

  it("fills only the free places when two hires come at once", async () => {
    const s = await setUp();
    const ask = () => addStaff(s.owned, { roomId: s.smithy.id }, GM, s.deps);

    const answers = await Promise.all([ask(), ask()]);

    expect(answers.map((a) => a.ok && a.value).sort()).toEqual([
      "full",
      "hired",
    ]);
    expect(hirelings(s.smithy)).toHaveLength(1);
  });

  it("refuses an owner away and out of touch or out of commission, but not a GM", async () => {
    const s = await setUp();
    s.state.presence = AWAY;
    const away = await addStaff(
      s.owned,
      { roomId: s.smithy.id },
      PLAYER,
      s.deps,
    );
    s.state.presence = { ...PRESENT, outOfCommission: true };
    const out = await addStaff(
      s.owned,
      { roomId: s.smithy.id },
      PLAYER,
      s.deps,
    );
    const gm = await addStaff(s.owned, { roomId: s.smithy.id }, GM, s.deps);

    expect([away, out, gm]).toEqual([
      { ok: true, value: "away" },
      { ok: true, value: "out-of-commission" },
      { ok: true, value: "hired" },
    ]);
  });

  it("refuses a request it can't read", async () => {
    const s = await setUp();

    const answer = await addStaff(s.owned, { roomId: "a.b" }, GM, s.deps);

    expect(answer).toEqual({ ok: false, code: "malformed" });
  });
});
