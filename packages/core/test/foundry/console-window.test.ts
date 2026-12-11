import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createConsoleWindow,
  type ConsoleDeps,
} from "../../src/foundry/console-window.ts";
import type { ChoiceDeps } from "../../src/foundry/choice-buttons.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
  FakeItem,
} from "../fakes.ts";
import type { SetupFacts } from "../../src/domain/setup-check.ts";
import type { ConsoleSetupDeps } from "../../src/foundry/console-setup.ts";

type Handler = () => void;

/** An element as the window wires it: listeners kept by event name. */
class FakeElement {
  readonly listeners = new Map<string, Handler[]>();
  open = false;
  disabled = false;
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
  closest(): null {
    return null;
  }
}

class FakeContent {
  innerHTML = "";
  readonly style: Record<string, string> = {};
  advance = new FakeElement();
  applyAll = new FakeElement();
  how = new FakeElement();
  finish = new FakeElement();
  setupButton = new FakeElement();
  rows: FakeElement[] = [];
  fixes: FakeElement[] = [];
  querySelector(selector: string): FakeElement | null {
    if (selector.includes("apply-all")) return this.applyAll;
    if (selector.includes("finish")) return this.finish;
    if (selector.includes("data-ib-how")) {
      // As in the browser: freshly drawn, it is open as its markup says.
      this.how.open = this.innerHTML.includes("data-ib-how open");
      return this.how;
    }
    if (selector.includes("'setup'")) return this.setupButton;
    return selector.includes("advance") ? this.advance : null;
  }
  sheets: FakeElement[] = [];
  querySelectorAll(selector = ""): FakeElement[] {
    if (selector.includes("data-ib-sheet")) return this.sheets;
    return selector.includes("setup-fix") ? this.fixes : this.rows;
  }
}

/** Foundry's ApplicationV2, as far as the window uses it. */
class FakeApplication {
  static instances: FakeApplication[] = [];
  readonly content = new FakeContent();
  element: { style: Record<string, string> } | null = null;
  rendered = false;
  renders = 0;
  fronted = 0;
  constructor() {
    FakeApplication.instances.push(this);
  }
  async render(): Promise<this> {
    this.renders += 1;
    const html = await this._renderHTML();
    this.element = { style: {} };
    this._replaceHTML(html, this.content);
    this.rendered = true;
    return this;
  }
  /**
   * A draw into content the window hasn't filled yet, as when the drawn
   * HTML changed: the test's elements are wired again.
   */
  async redraw(): Promise<this> {
    this.renders += 1;
    const html = await this._renderHTML();
    this.element = { style: {} };
    this._replaceHTML(html, new Proxy(this.content, {}));
    this.rendered = true;
    return this;
  }
  bringToFront(): void {
    this.fronted += 1;
  }
  _renderHTML(): Promise<unknown> {
    return Promise.resolve("");
  }
  _replaceHTML(_result: unknown, _content: FakeContent): void {
    // Replaced by the window.
  }
}

async function setup() {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const deps: ConsoleDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    gm: memoryGmState(),
    advance: vi.fn(() => Promise.resolve(true)),
    onError: vi.fn(),
  };
  const console = createConsoleWindow(FakeApplication, deps);
  const app = () => {
    const found = FakeApplication.instances[0];
    if (!found) throw new Error("The window wasn't created");
    return found;
  };
  return { world, character, bastion, deps, console, app };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
});

describe("the Turn Console window", () => {
  it("has dnd5e's look, as the module's other windows have", async () => {
    // Arrange
    const { console, app } = await setup();

    // Act
    console.open();
    await flush();

    // Assert
    const made = app().constructor as unknown as {
      DEFAULT_OPTIONS: { classes: readonly string[] };
    };
    expect(made.DEFAULT_OPTIONS.classes).toEqual(
      expect.arrayContaining(["immersive-bastions-window", "dnd5e2"]),
    );
  });

  it("opens with a row for each character with a bastion", async () => {
    // Arrange
    const { console, app } = await setup();

    // Act
    console.open();
    await flush();

    // Assert
    expect(app().content.innerHTML).toContain(`data-ib-row="Actor.`);
    expect(app().content.innerHTML).toContain("Hero");
    expect(app().element?.style.maxHeight).toBe("calc(100vh - 32px)");
  });

  it("shows the casters visiting each bastion", async () => {
    // Arrange
    const { world, character, console, app } = await setup();
    character.addItem({
      _id: "circleRoom000001",
      name: "Circle",
      type: "facility",
      system: {
        type: { value: "special", subtype: "teleportationCircle" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });
    const bastion = world.actors.find((a) => a.type === "group");
    await bastion?.setFlag("immersive-bastions", "visits", {
      circleRoom000001: { daysLeft: 7 },
    });

    // Act
    console.open();
    await flush();

    // Assert
    expect(app().content.innerHTML).toContain(
      "immersive-bastions.console.visit",
    );
  });

  it("opens the same window again and brings it to the front", async () => {
    // Arrange
    const { console, app } = await setup();
    console.open();
    await flush();

    // Act
    console.open();
    await flush();

    // Assert
    expect(FakeApplication.instances).toHaveLength(1);
    expect(app().renders).toBe(2);
    expect(app().fronted).toBe(2);
  });

  it("advances the turn with dnd5e's call", async () => {
    // Arrange
    const { console, app, deps } = await setup();
    console.open();
    await flush();

    // Act
    app().content.advance.fire("click");

    // Assert
    expect(deps.advance).toHaveBeenCalledTimes(1);
  });

  it("reports a failed advance", async () => {
    // Arrange
    const { console, app, deps } = await setup();
    const failure = new Error("no");
    vi.mocked(deps.advance).mockRejectedValueOnce(failure);
    console.open();
    await flush();

    // Act
    app().content.advance.fire("click");
    await flush();

    // Assert
    expect(deps.onError).toHaveBeenCalledWith(failure);
  });

  it("keeps Advance off while dnd5e's confirm is open: a second press opens no second confirm", async () => {
    // Arrange: dnd5e's confirm, not yet answered
    const { console, app, deps } = await setup();
    let answer = (): void => undefined;
    vi.mocked(deps.advance).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve(true);
          };
        }),
    );
    console.open();
    await flush();
    const advance = app().content.advance;

    // Act
    advance.fire("click");
    advance.fire("click");
    const whileOpen = advance.disabled;
    answer();
    await flush();

    // Assert
    expect(deps.advance).toHaveBeenCalledTimes(1);
    expect(whileOpen).toBe(true);
    expect(advance.disabled).toBe(false);
  });

  it("keeps Advance off in a redraw while the confirm is open, then on again", async () => {
    // Arrange: the confirm open, and a change drawing the window again
    const { console, app, deps } = await setup();
    let answer = (): void => undefined;
    vi.mocked(deps.advance).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve(false);
          };
        }),
    );
    console.open();
    await flush();
    app().content.advance.fire("click");
    const redrawn = new FakeElement();
    app().content.advance = redrawn;
    await app().redraw();

    // Act
    redrawn.fire("click");
    const whileOpen = redrawn.disabled;
    answer();
    await flush();

    // Assert
    expect(deps.advance).toHaveBeenCalledTimes(1);
    expect(whileOpen).toBe(true);
    expect(redrawn.disabled).toBe(false);
  });

  it("opens a character's Bastion window from its row", async () => {
    // Arrange
    const { app, deps, character } = await setup();
    const openBastion = vi.fn();
    const withWindow = createConsoleWindow(FakeApplication, {
      ...deps,
      openBastion,
    });
    FakeApplication.instances = [];
    withWindow.open();
    await flush();
    const button = new FakeElement({ ibBastion: character.uuid });
    app().content.rows = [button, new FakeElement({})];
    await app().redraw();

    // Act
    for (const row of app().content.rows) row.fire("click");

    // Assert
    expect(app().content.innerHTML).toContain("data-ib-bastion");
    expect(openBastion).toHaveBeenCalledWith(character.uuid);
  });

  it("opens a character's roster from its row", async () => {
    // Arrange
    const { app, deps, world, character } = await setup();
    const openRoster = vi.fn();
    const withRoster = createConsoleWindow(FakeApplication, {
      ...deps,
      openRoster,
    });
    FakeApplication.instances = [];
    withRoster.open();
    await flush();
    const button = new FakeElement({ ibRoster: character.uuid });
    app().content.rows = [button, new FakeElement({})];
    await app().redraw();

    // Act
    for (const row of app().content.rows) row.fire("click");

    // Assert
    expect(app().content.innerHTML).toContain("data-ib-roster");
    expect(openRoster).toHaveBeenCalledTimes(1);
    expect(openRoster).toHaveBeenCalledWith(character.uuid);
    expect(world.notices).toEqual([]);
  });

  it("keeps a row open across renders", async () => {
    // Arrange
    const { console, app, character } = await setup();
    const row = new FakeElement({ ibRow: character.uuid });
    console.open();
    await flush();
    app().content.rows = [row];
    await app().redraw();

    // Act
    row.open = true;
    row.fire("toggle");
    await app().redraw();

    // Assert
    expect(app().content.innerHTML).toContain(
      `data-ib-row="${character.uuid}" open`,
    );
  });

  it("forgets a row closed again", async () => {
    // Arrange
    const { console, app, character } = await setup();
    console.open();
    await flush();
    const row = new FakeElement({ ibRow: character.uuid });
    app().content.rows = [row];
    await app().redraw();
    row.open = true;
    row.fire("toggle");

    // Act
    row.open = false;
    row.fire("toggle");
    await app().redraw();

    // Assert
    expect(app().content.innerHTML).not.toContain(" open>");
  });

  it("asks for a redraw while Foundry is still drawing the window", async () => {
    // Arrange: Foundry reports "not rendered" until a draw is done
    const { console, app } = await setup();
    console.open();
    await flush();
    app().rendered = false;

    // Act
    console.refresh();

    // Assert: Foundry queues it, and skips it for a closed window
    expect(app().renders).toBe(2);
  });

  it("doesn't refresh a window that isn't open", async () => {
    const { console } = await setup();

    console.refresh();

    expect(FakeApplication.instances).toHaveLength(0);
  });

  it("refreshes an open window at most once a second", async () => {
    // Arrange
    const { console, app } = await setup();
    console.open();
    await flush();
    vi.useFakeTimers();

    // Act
    console.refresh();
    console.refresh();
    console.refresh();

    // Assert
    expect(app().renders).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(app().renders).toBe(3);
  });
});

describe("the Turn Console's redraws (docs/PLAN.md 13, item 354)", () => {
  const as = <T extends object>(doc: T, documentName: string) =>
    Object.assign(doc, { documentName });

  it("redraws for the actors and items it shows and the settings it reads, not for others", async () => {
    // Arrange
    const { console, app, character, bastion } = await setup();
    console.open();
    await flush();
    vi.useFakeTimers();
    const npc = as(new FakeActor({ type: "npc" }), "Actor");
    const sword = new FakeItem({ type: "weapon" });
    sword.parent = npc;
    const facility = character.items.all[0];
    const worldFacility = new FakeItem({ type: "facility" });
    const shown: unknown[] = [
      as(character, "Actor"),
      as(bastion, "Actor"),
      facility,
      worldFacility,
      { documentName: "Setting", key: "dnd5e.bastionConfiguration" },
      { documentName: "Setting", key: "immersive-bastions.gmState" },
      { documentName: "Setting", key: "core.compendiumConfiguration" },
      { documentName: "JournalEntry" },
    ];
    const ignored: unknown[] = [
      npc,
      as(new FakeActor({ type: "group" }), "Actor"),
      sword,
      new FakeItem({ type: "weapon" }),
      { documentName: "Setting", key: "core.chatBubbles" },
    ];

    // Act
    const draws = (changed: unknown): number => {
      const before = app().renders;
      console.refresh(changed);
      vi.advanceTimersByTime(1000);
      return app().renders - before;
    };

    // Assert
    expect(ignored.map(draws)).toEqual(ignored.map(() => 0));
    expect(shown.map(draws)).toEqual(shown.map(() => 1));
  });

  it("leaves the content alone when a redraw draws the same", async () => {
    // Arrange
    const { console, app } = await setup();
    console.open();
    await flush();
    const wired = app().content.advance.listeners.get("click")?.length;

    // Act
    await app().render();

    // Assert
    expect(wired).toBe(1);
    expect(app().content.advance.listeners.get("click")).toHaveLength(1);
  });
});

describe("events held for the GM in the Turn Console", () => {
  const M = "immersive-bastions";

  /** A console whose GM's client applies what it is asked to. */
  async function held(reply: GmAnswer = { ok: true, value: "applied" }) {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "eventChoices", {
      h2: { id: "h2", kind: "held", turn: 2, event: "treasure" },
      h1: { id: "h1", kind: "held", turn: 1, event: "attack" },
      a: { id: "a", kind: "aid", turn: 1 },
    });
    const askGm = vi.fn(async (_action: string, payload: unknown) => {
      const { choiceId } = payload as { choiceId: string };
      if (reply.ok) await ctx.bastion.unsetFlag(M, `eventChoices.${choiceId}`);
      return reply;
    });
    const choices: ChoiceDeps = {
      port: ctx.world.port,
      isGM: () => true,
      canManage: () => true,
      askGm,
      tell: vi.fn(() => true),
      onError: vi.fn(),
    };
    FakeApplication.instances = [];
    const console = createConsoleWindow(FakeApplication, {
      ...ctx.deps,
      choices,
    });
    console.open();
    await flush();
    return { ...ctx, askGm, choices };
  }

  const applied = (character: { uuid: string }, choiceId: string) => [
    "eventAnswer",
    { characterUuid: character.uuid, choiceId, answer: { how: "apply" } },
  ];

  it("lists the held events in their character's row", async () => {
    const { app } = await held();

    expect(app().content.innerHTML).toContain('data-ib-choice-id="h1"');
    expect(app().content.innerHTML).toContain('data-ib-choice-id="h2"');
  });

  it("applies every held event with Apply all, oldest first, and says how many", async () => {
    // Arrange
    const { app, askGm, character, world } = await held();

    // Act
    app().content.applyAll.fire("click");
    await flush();

    // Assert
    expect(askGm.mock.calls).toEqual([
      applied(character, "h1"),
      applied(character, "h2"),
    ]);
    expect(world.notices).toEqual([
      { level: "info", message: `${M}.console.appliedAll {"count":"2"}` },
    ]);
  });

  it("applies them once when Apply all is pressed twice", async () => {
    // Arrange
    const { app, askGm, character } = await held();

    // Act
    app().content.applyAll.fire("click");
    app().content.applyAll.fire("click");
    await flush();

    // Assert
    expect(askGm.mock.calls).toEqual([
      applied(character, "h1"),
      applied(character, "h2"),
    ]);
  });

  it("stops Apply all at the first refusal and says why", async () => {
    // Arrange
    const { app, askGm, world, choices } = await held(refused("no-gm"));

    // Act
    app().content.applyAll.fire("click");
    await flush();

    // Assert
    expect(askGm).toHaveBeenCalledOnce();
    expect(choices.tell).toHaveBeenCalledWith(
      refused("no-gm"),
      `${M}.events.outcome`,
    );
    expect(world.notices).toEqual([]);
  });

  it("asks the GM's client to apply one from its row", async () => {
    // Arrange
    const { app, askGm, character } = await held();
    app().content.rows = [
      new FakeElement({ ibChoice: "apply", ibChoiceId: "h1" }),
    ];
    await app().redraw();

    // Act
    app().content.rows[0]?.fire("click");
    await flush();

    // Assert
    expect(askGm.mock.calls).toEqual([applied(character, "h1")]);
  });
});

describe("the setup checklist in the window", () => {
  const facts: SetupFacts = {
    bastionsOn: true,
    turnDays: 7,
    calendar: false,
    facilities: {
      open: ["Bastions"],
      hidden: [],
      excluded: [],
      worldItems: false,
      dmgOff: false,
    },
    eventTable: { kind: "own" },
    confirmEvents: true,
  };

  function withSetup(patch: Partial<ConsoleSetupDeps> = {}, startDone = false) {
    let done = startDone;
    const setup: ConsoleSetupDeps = {
      facts: () => Promise.resolve(facts),
      done: () => done,
      finish: vi.fn(() => {
        done = true;
        return Promise.resolve();
      }),
      fix: vi.fn(() => Promise.resolve()),
      openSheet: vi.fn(() => Promise.resolve()),
      ...patch,
    };
    return setup;
  }

  async function openWith(checklist: ConsoleSetupDeps) {
    const made = await setup();
    const console = createConsoleWindow(FakeApplication, {
      ...made.deps,
      setup: checklist,
    });
    console.open();
    await flush();
    return { ...made, console };
  }

  it("shows the checklist until Done, then a Setup button", async () => {
    // Arrange
    const deps = withSetup();
    const { app } = await openWith(deps);
    expect(app().content.innerHTML).toContain("ib-setup");

    // Act
    app().content.finish.fire("click");
    await flush();
    await flush();

    // Assert
    expect(deps.finish).toHaveBeenCalled();
    expect(app().content.innerHTML).not.toContain("ib-setup");
    expect(app().content.innerHTML).toContain('data-ib-console="setup"');
  });

  it("draws again only once Done is saved, so the checklist never flickers back", async () => {
    // Arrange: saving takes a while, as a world setting does
    let done = false;
    let save = (): void => undefined;
    const deps = withSetup({
      done: () => done,
      finish: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            save = () => {
              done = true;
              resolve();
            };
          }),
      ),
    });
    const { app } = await openWith(deps);
    const before = app().renders;

    // Act
    app().content.finish.fire("click");
    await flush();
    const whileSaving = app().renders;
    save();
    await flush();
    await flush();

    // Assert
    expect(whileSaving).toBe(before);
    expect(app().content.innerHTML).not.toContain("ib-setup");
  });

  it("saves Done once when it is pressed twice", async () => {
    // Arrange
    const deps = withSetup();
    const { app } = await openWith(deps);

    // Act
    app().content.finish.fire("click");
    app().content.finish.fire("click");
    await flush();

    // Assert
    expect(deps.finish).toHaveBeenCalledTimes(1);
  });

  it("folds the steps after Done when the GM never opened them", async () => {
    // Arrange: the steps drawn open beside the checklist, and the toggle
    // event a browser fires for a details drawn open
    const { app } = await openWith(withSetup());
    expect(app().content.innerHTML).toContain("data-ib-how open>");
    app().content.how.fire("toggle");

    // Act
    app().content.finish.fire("click");
    await flush();
    await flush();

    // Assert
    expect(app().content.innerHTML).toContain("data-ib-how>");
  });

  it("shows it again from the Setup button", async () => {
    // Arrange
    const { app } = await openWith(withSetup({}, true));
    expect(app().content.innerHTML).not.toContain("ib-setup");

    // Act
    app().content.setupButton.fire("click");
    await flush();

    // Assert
    expect(app().content.innerHTML).toContain("ib-setup");
  });

  it("runs a line's fix, and nothing for an unknown one", async () => {
    // Arrange
    const deps = withSetup();
    const { app } = await openWith(deps);
    app().content.fixes = [
      new FakeElement({ ibSetupFix: "confirmOff" }),
      new FakeElement({ ibSetupFix: "deleteWorld" }),
    ];
    await app().redraw();

    // Act
    for (const button of app().content.fixes) button.fire("click");
    await flush();

    // Assert
    expect(deps.fix).toHaveBeenCalledTimes(1);
    expect(deps.fix).toHaveBeenCalledWith("confirmOff");
  });

  it("runs a fix once when it is pressed twice", async () => {
    // Arrange
    const deps = withSetup();
    const { app } = await openWith(deps);
    const fix = new FakeElement({ ibSetupFix: "confirmOff" });
    app().content.fixes = [fix];
    await app().redraw();

    // Act
    fix.fire("click");
    fix.fire("click");
    await flush();

    // Assert
    expect(deps.fix).toHaveBeenCalledTimes(1);
  });

  it("keeps a fix off in a redraw while it runs, then on again", async () => {
    // Arrange: dnd5e's create dialog not yet answered, and the console
    // drawn again meanwhile, with a new button for the same fix
    let answer = (): void => undefined;
    const deps = withSetup({
      fix: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            answer = resolve;
          }),
      ),
    });
    const { app } = await openWith(deps);
    const pressed = new FakeElement({ ibSetupFix: "createFacility" });
    app().content.fixes = [pressed];
    await app().redraw();
    pressed.fire("click");
    const redrawn = new FakeElement({ ibSetupFix: "createFacility" });
    const other = new FakeElement({ ibSetupFix: "confirmOff" });
    app().content.fixes = [redrawn, other];
    await app().redraw();

    // Act
    redrawn.fire("click");
    const whileOpen = [redrawn.disabled, other.disabled];
    answer();
    await flush();

    // Assert
    expect(deps.fix).toHaveBeenCalledTimes(1);
    expect(whileOpen).toEqual([true, false]);
    expect(redrawn.disabled).toBe(false);
  });

  it("draws the console without the checklist when its facts can't be read", async () => {
    // Arrange
    const failure = new Error("no packs");
    const deps = withSetup({ facts: () => Promise.reject(failure) });

    // Act
    const { app, deps: consoleDeps } = await openWith(deps);

    // Assert
    expect(app().content.innerHTML).not.toContain("ib-setup");
    expect(app().content.innerHTML).toContain("data-ib-row");
    expect(consoleDeps.onError).toHaveBeenCalledWith(failure);
  });
});

describe("the rows and the guidance in the window", () => {
  it("shows each row's portrait and dnd5e's name for the bastion", async () => {
    // Arrange
    const { character, console, app } = await setup();
    Object.assign(character, { img: "portraits/hero.webp" });
    character.system.bastion = { name: "Hero's Keep" };

    // Act
    console.open();
    await flush();

    // Assert
    expect(app().content.innerHTML).toContain('src="portraits/hero.webp"');
    expect(app().content.innerHTML).toContain("Hero&#39;s Keep");
  });

  it("keeps the steps open or folded as the GM left them", async () => {
    // Arrange
    const { console, app } = await setup();
    console.open();
    await flush();
    expect(app().content.innerHTML).toContain("data-ib-how>");

    // Act
    app().content.how.open = true;
    app().content.how.fire("toggle");
    await app().redraw();

    // Assert
    expect(app().content.innerHTML).toContain("data-ib-how open>");
  });

  it("names characters who could start a bastion and opens one's sheet", async () => {
    // Arrange
    vi.stubGlobal("CONFIG", {
      DND5E: {
        facilities: { advancement: { basic: { 5: 2 }, special: { 5: 2 } } },
      },
    });
    const { world, deps, character } = await setup();
    const kira = new FakeActor({
      name: "Kira",
      type: "character",
      system: { details: { level: 5 } },
    });
    const young = new FakeActor({
      name: "Young",
      type: "character",
      system: { details: { level: 3 } },
    });
    world.actors.push(kira, young);
    const openSheet = vi.fn();
    const console = createConsoleWindow(FakeApplication, {
      ...deps,
      openSheet,
    });
    console.open();
    await flush();
    const content = FakeApplication.instances[0]?.content;
    if (!content) throw new Error("The window wasn't created");
    content.sheets = [new FakeElement({ ibSheet: kira.uuid })];
    await FakeApplication.instances[0]?.redraw();

    // Act
    content.sheets[0]?.fire("click");

    // Assert
    expect(content.innerHTML).toContain(`data-ib-sheet="${kira.uuid}"`);
    expect(content.innerHTML).not.toContain(
      `data-ib-sheet="${character.uuid}"`,
    );
    expect(content.innerHTML).not.toContain('data-ib-sheet="Actor.' + "hero");
    expect(openSheet).toHaveBeenCalledWith(kira.uuid);
    vi.unstubAllGlobals();
  });
});

describe("orders in the Turn Console (PLAN-PLAY-FIXES.md 6)", () => {
  it("shows open orders, the row's Lock and the toolbar's Lock orders", async () => {
    // Arrange
    const { bastion, console, app } = await setup();
    await bastion.setFlag("immersive-bastions", "turnRecord", {
      mode: "maintain",
      eventRolled: false,
      idleTurns: 0,
    });

    // Act
    console.open();
    await flush();

    // Assert
    const html = app().content.innerHTML;
    expect(html).toContain('data-ib-console="lock"');
    expect(html).toContain("data-ib-orders-lock=");
  });
});
