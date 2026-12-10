import { describe, expect, it } from "vitest";
import type { QueuedOrder, WeekPlan } from "../../src/domain/week-plan.ts";
import {
  planEdit,
  planPanelHtml,
  type PlanPanelState,
  type PlanRoomView,
} from "../../src/foundry/plan-panel.ts";

const M = "immersive-bastions";
const T = `${M}.plan`;

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")}]`
    : key;

const order = (id: string, gold = 15): QueuedOrder => ({
  id,
  activityId: "craftOrder000000",
  order: "craft",
  config: { costs: { days: 7, gold } },
  label: `Craft ${id}`,
});

const room = (patch: Partial<PlanRoomView> = {}): PlanRoomView => ({
  id: "f1",
  name: "Smithy",
  orders: [{ activityId: "craftOrder000000", order: "craft" }],
  room: { queue: [], repeat: null },
  ...patch,
});

const state = (patch: Partial<PlanPanelState> = {}): PlanPanelState => ({
  rooms: [room()],
  costs: { oneOffs: 0, oneOffGp: 0, repeats: 0, repeatGp: 0 },
  dropped: 0,
  canManage: true,
  ...patch,
});

describe("planPanelHtml", () => {
  it("shows nothing when no room takes orders", () => {
    expect(planPanelHtml(state({ rooms: [] }), l)).toBe("");
  });

  it("offers each of a room's orders to queue", () => {
    // Arrange
    const rooms = [
      room({
        orders: [
          { activityId: "craftOrder000000", order: "craft" },
          { activityId: "harvestOrder0000", order: "harvest" },
        ],
      }),
    ];

    // Act
    const html = planPanelHtml(state({ rooms }), l);

    // Assert
    expect(html).toContain('data-ib-guide-link="orders"');
    // The "?" beside the intro, in its row, never on a line of its own.
    expect(html).toMatch(
      /<div class="ib-row"><p class="ib-muted ib-grow">[^<]*<\/p><button[^>]*data-ib-guide-link="orders"/,
    );
    expect(html).toContain(`data-ib-plan-queue="craftOrder000000"`);
    expect(html).toContain(`data-ib-plan-queue="harvestOrder0000"`);
    expect(html).toContain(
      `${T}.queue[order=DND5E.FACILITY.Orders.harvest.inf]`,
    );
    expect(html).toContain(`${T}.empty`);
  });

  it("puts a room's Plan buttons in a row of their own under its name", () => {
    // Arrange
    const rooms = [
      room({
        orders: [
          { activityId: "craftOrder000000", order: "craft" },
          { activityId: "harvestOrder0000", order: "harvest" },
        ],
      }),
    ];

    // Act
    const html = planPanelHtml(state({ rooms }), l);
    const watcher = planPanelHtml(state({ rooms, canManage: false }), l);

    // Assert
    expect(html).toMatch(
      /<li class="ib-card" data-ib-plan-room="f1"><strong>Smithy<\/strong><div class="ib-row"><button[^>]*data-ib-plan-queue="craftOrder000000"[^]*?<button[^>]*data-ib-plan-queue="harvestOrder0000"[^>]*>[^]*?<\/button><\/div>/,
    );
    expect(watcher).toContain(
      '<li class="ib-card" data-ib-plan-room="f1"><strong>Smithy</strong><p class="ib-muted">',
    );
  });

  it("lists the queue in order, with what each costs", () => {
    // Arrange
    const rooms = [
      room({ room: { queue: [order("a"), order("b", 5)], repeat: null } }),
    ];

    // Act
    const html = planPanelHtml(state({ rooms }), l);

    // Assert
    const first = html.indexOf(`${T}.entry[label=Craft a,days=7,gold=15]`);
    const second = html.indexOf(`${T}.entry[label=Craft b,days=7,gold=5]`);
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(html).not.toContain(`${T}.empty`);
  });

  it("gives the first order no way up and the last no way down", () => {
    // Arrange
    const rooms = [
      room({ room: { queue: [order("a"), order("b")], repeat: null } }),
    ];

    // Act
    const html = planPanelHtml(state({ rooms }), l);

    // Assert
    expect(html).toMatch(
      /data-ib-plan-action="up" data-ib-plan-room="f1" data-ib-plan-entry="a"[^>]*disabled/,
    );
    expect(html).toMatch(
      /data-ib-plan-action="down" data-ib-plan-room="f1" data-ib-plan-entry="b"[^>]*disabled/,
    );
    expect(html).not.toMatch(
      /data-ib-plan-action="down" data-ib-plan-room="f1" data-ib-plan-entry="a"[^>]*disabled/,
    );
  });

  it("shows the repeating order apart, with a way to stop it", () => {
    const rooms = [room({ room: { queue: [], repeat: order("r", 5) } })];

    const html = planPanelHtml(state({ rooms }), l);

    expect(html).toContain(`${T}.everyWeek`);
    expect(html).toContain(
      `data-ib-plan-action="unrepeat" data-ib-plan-room="f1" data-ib-plan-entry="r"`,
    );
    expect(html).not.toContain(`${T}.empty`);
  });

  it("totals the one-off orders and a week of repeats", () => {
    const costs = { oneOffs: 3, oneOffGp: 45, repeats: 2, repeatGp: 12 };

    const html = planPanelHtml(state({ costs }), l);

    expect(html).toContain(
      `${T}.totals[oneOffs=3,oneOffGp=45,repeats=2,repeatGp=12]`,
    );
  });

  it("warns about entries it couldn't read", () => {
    expect(planPanelHtml(state({ dropped: 2 }), l)).toContain(
      `${T}.dropped[count=2]`,
    );
    expect(planPanelHtml(state(), l)).not.toContain(`${T}.dropped`);
  });

  it("shows the plan without buttons to someone who can't change it", () => {
    const rooms = [room({ room: { queue: [order("a")], repeat: null } })];

    const html = planPanelHtml(state({ rooms, canManage: false }), l);

    expect(html).toContain("Craft a");
    // The guide's "?" is for anyone; nothing else is a button.
    const rest = html.replace(
      /<button[^>]*data-ib-guide-link[^>]*>\?<\/button>/,
      "",
    );
    expect(rest).not.toContain("<button");
  });

  it("escapes names and labels chosen by players", () => {
    // Arrange
    const rooms = [
      room({
        name: `<img src=x onerror=alert(1)>`,
        room: {
          queue: [{ ...order("a"), label: `<b>bold</b>` }],
          repeat: null,
        },
      }),
    ];

    // Act
    const html = planPanelHtml(state({ rooms }), l);

    // Assert
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>bold");
    expect(html).toContain("&lt;b&gt;bold");
  });
});

describe("planEdit", () => {
  const plan: WeekPlan = {
    f1: { queue: [order("a"), order("b")], repeat: order("r") },
  };
  const ids = (p: WeekPlan) => ({
    queue: p.f1?.queue.map((o) => o.id),
    repeat: p.f1?.repeat?.id ?? null,
  });

  it.each([
    ["up", "b", { queue: ["b", "a"], repeat: "r" }],
    ["down", "a", { queue: ["b", "a"], repeat: "r" }],
    ["remove", "a", { queue: ["b"], repeat: "r" }],
    ["repeat", "a", { queue: ["b", "r"], repeat: "a" }],
    ["unrepeat", "r", { queue: ["a", "b", "r"], repeat: null }],
  ])("%s %s", (action, entry, expected) => {
    const edit = planEdit(action, "f1", entry);

    expect(edit && ids(edit(plan))).toEqual(expected);
  });

  it("knows no other action", () => {
    expect(planEdit("explode", "f1", "a")).toBeUndefined();
  });
});
