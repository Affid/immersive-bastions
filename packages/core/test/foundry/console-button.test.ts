import { describe, expect, it, vi } from "vitest";
import {
  CONSOLE_BUTTON_ID,
  placeConsoleButton,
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
