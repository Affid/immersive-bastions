import { describe, expect, it, vi } from "vitest";
import {
  runUndo,
  undoPart,
  wireUndo,
  type UndoDeps,
  type UndoRoot,
} from "../../src/foundry/console-undo.ts";
import { undoHtml } from "../../src/foundry/console-undo-view.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import type { UndoPreview } from "../../src/foundry/turn-undo-run.ts";
import type { RevertUi } from "../../src/foundry/turn-undo-wiring.ts";
import { fakeWorld } from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>) =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const preview = (over: Partial<UndoPreview> = {}): UndoPreview => ({
  uuid: "Actor.kira",
  name: "Kira <b>",
  img: "kira.webp",
  bastionName: "Stonewatch",
  turn: 12,
  days: 7,
  state: "ready",
  lines: [{ icon: "facility", text: "Smithy: runs again" }],
  blockers: [],
  ...over,
});

describe("undoHtml", () => {
  it("draws a block per character with its tick, lines and buttons", () => {
    // Arrange
    const view = {
      previews: [
        preview(),
        preview({
          uuid: "Actor.theron",
          name: "Theron",
          img: null,
          bastionName: "",
          state: "blocked",
          blockers: [{ icon: "storage", text: "Potion is gone" }],
        }),
        preview({
          uuid: "Actor.mira",
          name: "Mira",
          state: "missing",
          reason: "Too big",
        }),
        preview({ uuid: "Actor.ash", name: "Ash", state: "busy" }),
      ],
      unticked: new Set<string>(),
    };

    // Act
    const html = undoHtml(view, l);

    // Assert
    expect(html).toContain(
      'data-ib-undo-tick="Actor.kira" data-ib-undo-turn="12"',
    );
    expect(html).toContain("Kira &lt;b&gt;");
    expect(html).toMatch(/data-ib-undo-tick="Actor.kira"[^>]* checked>/);
    expect(html).toMatch(/data-ib-undo-tick="Actor.theron"[^>]* disabled>/);
    expect(html).toContain("Potion is gone");
    expect(html).toContain("Too big");
    expect(html).toContain("console.undo.busyNote");
    expect(html).toContain("console.undo.go {&quot;count&quot;:&quot;1&quot;}");
    expect(html).not.toMatch(/data-ib-undo="go" disabled/);
    expect(html).toMatch(
      /<div class="ib-row ib-foot"><button[^>]*ib-primary" data-ib-undo="go"/,
    );
  });

  it("says when nothing can be undone, its Undo off", () => {
    // Act
    const html = undoHtml({ previews: [], unticked: new Set() }, l);
    const unticked = undoHtml(
      { previews: [preview()], unticked: new Set(["Actor.kira"]) },
      l,
    );

    // Assert
    expect(html).toContain("console.undo.none");
    expect(html).toContain('data-ib-undo="go" disabled');
    expect(unticked).toContain('data-ib-undo="go" disabled');
  });
});

const undoMock = (answers: GmAnswer[]) =>
  vi.fn((_uuid: string, _turn?: number) =>
    Promise.resolve(answers.shift() ?? { ok: false, code: "failed" }),
  );

function revertOf(
  answers: GmAnswer[],
  previews: UndoPreview[] = [],
  undo = undoMock(answers),
): RevertUi {
  return {
    available: vi.fn(() => Promise.resolve(true)),
    preview: vi.fn(() => Promise.resolve(previews)),
    undo,
  };
}

function deps(revert?: RevertUi): UndoDeps & { told: GmAnswer[] } {
  const world = fakeWorld();
  const told: GmAnswer[] = [];
  return {
    ...(revert ? { revert } : {}),
    port: world.port,
    tell: (answer) => told.push(answer),
    onError: vi.fn(),
    told,
  };
}

describe("undoPart", () => {
  it("shows the button, then the previews when open", async () => {
    // Arrange
    const revert = revertOf([], [preview()]);
    const d = deps(revert);

    // Act
    const closed = await undoPart(d, false, new Set());
    const open = await undoPart(d, true, new Set(["x"]));
    const none = await undoPart(deps(), true, new Set());

    // Assert
    expect(closed).toEqual({ available: true, open: false });
    expect(open?.view?.previews).toHaveLength(1);
    expect(open?.view?.unticked).toEqual(new Set(["x"]));
    expect(none).toBeUndefined();
  });

  it("reports a failure and shows nothing", async () => {
    // Arrange
    const revert = revertOf([]);
    revert.available = () => Promise.reject(new Error("chunk"));
    const d = deps(revert);

    // Act / Assert
    expect(await undoPart(d, false, new Set())).toBeUndefined();
    expect(d.onError).toHaveBeenCalled();
  });
});

describe("runUndo", () => {
  it("asks for each, counts what was undone and tells the rest", async () => {
    // Arrange
    const undo = undoMock([
      { ok: true, value: { result: "reverted" } },
      { ok: true, value: { result: "changed" } },
      { ok: false, code: "stale" },
    ]);
    const revert = revertOf([], [], undo);
    const d = deps(revert);
    const notices: string[] = [];
    d.port.notify = (_level, message) => notices.push(message);

    // Act
    await runUndo(
      [
        { uuid: "Actor.a", turn: 3, name: "A" },
        { uuid: "Actor.b", turn: 3, name: "B" },
        { uuid: "Actor.c", turn: 3, name: "C" },
      ],
      d,
      l,
    );

    // Assert
    expect(undo).toHaveBeenCalledWith("Actor.a", 3);
    expect(notices).toEqual([
      'immersive-bastions.console.undo.changed {"name":"B"}',
      'immersive-bastions.console.undo.done {"count":"1"}',
    ]);
    expect(d.told).toEqual([{ ok: false, code: "stale" }]);
  });
});

type Handler = () => void;

class Element {
  readonly listeners = new Map<string, Handler[]>();
  checked = false;
  disabled = false;
  textContent: string | null = "";
  readonly dataset: Record<string, string>;
  constructor(dataset: Record<string, string> = {}) {
    this.dataset = dataset;
  }
  addEventListener(event: string, fn: Handler): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
  }
  fire(event: string): void {
    for (const fn of this.listeners.get(event) ?? []) fn();
  }
}

describe("wireUndo", () => {
  it("toggles, closes, updates the count and undoes the ticked", async () => {
    // Arrange
    const button = new Element();
    const cancel = new Element();
    const go = new Element();
    const label = new Element();
    const kira = new Element({
      ibUndoTick: "Actor.kira",
      ibUndoTurn: "12",
      ibUndoName: "Kira",
    });
    const theron = new Element({
      ibUndoTick: "Actor.theron",
      ibUndoTurn: "12",
    });
    kira.checked = true;
    theron.checked = true;
    const root: UndoRoot = {
      querySelector: (s) =>
        s.includes("'undo'")
          ? button
          : s.includes("cancel")
            ? cancel
            : s.includes("'go'")
              ? go
              : s.includes("label")
                ? label
                : null,
      querySelectorAll: () => [kira, theron],
    };
    const undo = undoMock([{ ok: true, value: { result: "reverted" } }]);
    const revert = revertOf([], [], undo);
    const ui = { toggle: vi.fn(), close: vi.fn(), tick: vi.fn() };
    wireUndo(root, deps(revert), ui, l);

    // Act
    button.fire("click");
    cancel.fire("click");
    theron.checked = false;
    theron.fire("change");
    go.fire("click");
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(ui.toggle).toHaveBeenCalledTimes(1);
    expect(ui.tick).toHaveBeenCalledWith("Actor.theron", false);
    expect(label.textContent).toBe(
      'immersive-bastions.console.undo.go {"count":"1"}',
    );
    expect(undo).toHaveBeenCalledTimes(1);
    expect(undo).toHaveBeenCalledWith("Actor.kira", 12);
    expect(ui.close).toHaveBeenCalledTimes(2);
  });
});
