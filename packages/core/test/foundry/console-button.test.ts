import { describe, expect, it, vi } from "vitest";
import {
  CONSOLE_BUTTON_ID,
  DIRECTORY_BUTTON_CLASS,
  placeConsoleButton,
  placeDirectoryButton,
  type ButtonDocument,
} from "../../src/foundry/console-button.ts";

/** A page as the button sees it: elements by id, in a column. */
class FakePage implements ButtonDocument {
  readonly column: FakeNode[] = [];
  constructor(ids: readonly string[]) {
    for (const id of ids) this.column.push(new FakeNode(this, id));
  }
  getElementById(id: string): FakeNode | null {
    return this.column.find((n) => n.id === id) ?? null;
  }
  createElement(): FakeNode {
    return new FakeNode(this, "");
  }
  order(): string[] {
    return this.column.map((n) => n.id);
  }
}

class FakeNode {
  type = "";
  className = "";
  innerHTML = "";
  readonly attributes = new Map<string, string>();
  click: (() => void) | undefined;
  readonly page: FakePage;
  id: string;
  constructor(page: FakePage, id: string) {
    this.page = page;
    this.id = id;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  addEventListener(_event: string, fn: () => void): void {
    this.click = fn;
  }
  after(node: FakeNode): void {
    this.page.column.splice(this.page.column.indexOf(this) + 1, 0, node);
  }
  remove(): void {
    this.page.column.splice(this.page.column.indexOf(this), 1);
  }
}

const deps = (enabled = true) => ({
  enabled: () => enabled,
  label: `Turn <Console>`,
  open: vi.fn(),
});

describe("placeConsoleButton", () => {
  it("goes right under dnd5e's turn button", () => {
    const page = new FakePage(["scene-controls", "bastion-turn", "players"]);

    placeConsoleButton(page, deps());

    expect(page.order()).toEqual([
      "scene-controls",
      "bastion-turn",
      CONSOLE_BUTTON_ID,
      "players",
    ]);
  });

  it("takes the turn button's place when dnd5e's is switched off", () => {
    const page = new FakePage(["scene-controls", "players"]);

    placeConsoleButton(page, deps());

    expect(page.order()).toEqual([
      "scene-controls",
      CONSOLE_BUTTON_ID,
      "players",
    ]);
  });

  it("opens the console when clicked, with its label escaped", () => {
    // Arrange
    const page = new FakePage(["bastion-turn"]);
    const d = deps();
    placeConsoleButton(page, d);
    const button = page.getElementById(CONSOLE_BUTTON_ID);

    // Act
    button?.click?.();

    // Assert
    expect(d.open).toHaveBeenCalledTimes(1);
    expect(button?.type).toBe("button");
    expect(button?.innerHTML).toContain("Turn &lt;Console&gt;");
    expect(button?.attributes.get("style")).toContain("height: 32px");
  });

  it("is placed once, however often it's asked", () => {
    const page = new FakePage(["bastion-turn"]);

    placeConsoleButton(page, deps());
    placeConsoleButton(page, deps());

    expect(page.order()).toEqual(["bastion-turn", CONSOLE_BUTTON_ID]);
  });

  it("goes away when bastions are off or the user isn't a GM", () => {
    // Arrange
    const page = new FakePage(["bastion-turn"]);
    placeConsoleButton(page, deps());

    // Act
    placeConsoleButton(page, deps(false));

    // Assert
    expect(page.order()).toEqual(["bastion-turn"]);
  });

  it("does nothing without a page or a place for it", () => {
    const page = new FakePage(["players"]);

    placeConsoleButton(page, deps());
    placeConsoleButton(undefined, deps());

    expect(page.order()).toEqual(["players"]);
  });
});

/** The Actors directory's header, as the button sees it. */
class FakeActions {
  readonly children: FakeNode[] = [];
  querySelector(selector: string): FakeNode | null {
    return this.children.find((c) => selector === `.${c.className}`) ?? null;
  }
  append(node: FakeNode): void {
    this.children.push(node);
  }
}

function directory(withActions = true) {
  const actions = new FakeActions();
  const root = {
    querySelector: (selector: string) =>
      withActions && selector === ".header-actions" ? actions : null,
  };
  return { root, actions, page: new FakePage([]) };
}

const directoryDeps = (gm = true) => ({
  isGM: () => gm,
  label: "Bastions <b>",
  tooltip: "Bastion Turn Console",
  open: vi.fn(),
});

describe("placeDirectoryButton", () => {
  it("adds a Bastions button to the Actors directory's header for a GM", () => {
    // Arrange
    const { root, actions, page } = directory();
    const d = directoryDeps();

    // Act
    placeDirectoryButton(root, page, d);
    actions.children[0]?.click?.();

    // Assert
    expect(actions.children).toHaveLength(1);
    const button = actions.children[0];
    expect(button?.className).toBe(DIRECTORY_BUTTON_CLASS);
    expect(button?.type).toBe("button");
    expect(button?.innerHTML).toContain("Bastions &lt;b&gt;");
    expect(button?.innerHTML).toContain("fa-chess-rook");
    expect(button?.attributes.get("data-tooltip")).toBe("Bastion Turn Console");
    expect(d.open).toHaveBeenCalledTimes(1);
  });

  it("adds it once, however often the directory draws", () => {
    // Arrange
    const { root, actions, page } = directory();

    // Act
    placeDirectoryButton(root, page, directoryDeps());
    placeDirectoryButton(root, page, directoryDeps());

    // Assert
    expect(actions.children).toHaveLength(1);
  });

  it("adds nothing for a player, or without the header", () => {
    // Arrange
    const forPlayer = directory();
    const bare = directory(false);

    // Act
    placeDirectoryButton(forPlayer.root, forPlayer.page, directoryDeps(false));
    placeDirectoryButton(bare.root, bare.page, directoryDeps());
    placeDirectoryButton(null, bare.page, directoryDeps());

    // Assert
    expect(forPlayer.actions.children).toHaveLength(0);
    expect(bare.actions.children).toHaveLength(0);
  });
});
