import { describe, expect, it } from "vitest";
import { queueDialogOf } from "../../src/foundry/queue-dialog.ts";

interface Button {
  action: string;
  label: string;
  icon: string;
}

/** dnd5e's order dialog, as far as the queue dialog changes it. */
class FakeOrderDialog {
  static made: FakeOrderDialog[] = [];
  readonly activity: { order?: string };
  constructor(options: { activity: { order?: string } }) {
    this.activity = options.activity;
  }
  // A getter, as in dnd5e: a field would hide the queue dialog's getter.
  get subtitle(): string {
    return `Issue Order: ${this.activity.order ?? ""}`;
  }
  _prepareFooterContext(context: {
    buttons?: Button[];
  }): Promise<{ buttons?: Button[] }> {
    context.buttons = [
      {
        action: "use",
        label: "Execute Order",
        icon: "fas fa-hand-point-right",
      },
    ];
    return Promise.resolve(context);
  }
  static create(activity: { order?: string }, config: object): Promise<object> {
    FakeOrderDialog.made.push(new this({ activity }));
    return Promise.resolve({ ...config, costs: { days: 7, gold: 5 } });
  }
}

const labels = {
  button: "Queue order",
  subtitle: (order: string) => `Queue order: ${order}`,
};

describe("queueDialogOf", () => {
  it("is dnd5e's dialog, opened the same way", async () => {
    // Arrange
    const Dialog = queueDialogOf(FakeOrderDialog, labels);

    // Act
    const config = await Dialog.create({ order: "craft" }, { consume: false });

    // Assert
    expect(config).toEqual({ consume: false, costs: { days: 7, gold: 5 } });
    expect(FakeOrderDialog.made.at(-1)).toBeInstanceOf(FakeOrderDialog);
  });

  it("says it queues, in its subtitle and on its button", async () => {
    // Arrange
    const Dialog = queueDialogOf(FakeOrderDialog, labels);
    await Dialog.create({ order: "craft" }, {});
    const dialog = FakeOrderDialog.made.at(-1);

    // Act
    const footer = await dialog?._prepareFooterContext({});

    // Assert
    expect(dialog?.subtitle).toBe("Queue order: craft");
    expect(footer?.buttons).toEqual([
      { action: "use", label: "Queue order", icon: "fas fa-list-ol" },
    ]);
  });
});
