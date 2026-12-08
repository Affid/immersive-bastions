import { describe, expect, it, vi } from "vitest";
import {
  drawSheet,
  type SheetBastionDeps,
} from "../../src/foundry/sheet-bastion.ts";
import type { SheetInput } from "../../src/foundry/sheet-bastion-view.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

type Click = (event: { target: unknown }) => void;

class FakeSection {
  innerHTML = "";
  clicks: Click[] = [];
  addEventListener(_type: string, fn: Click): void {
    this.clicks.push(fn);
  }
  querySelector(): null {
    return null;
  }
  click(dataset: Record<string, string>): void {
    const button = { dataset, disabled: false };
    const target = { closest: () => button };
    for (const fn of this.clicks) fn({ target });
  }
}

function deps(): SheetBastionDeps {
  return {
    localize: (key) => key,
    openBastion: vi.fn(),
    pay: vi.fn(() => Promise.resolve()),
    maintain: vi.fn(() => Promise.resolve()),
    changeOrders: () => true,
    confirm: vi.fn(() => Promise.resolve(true)),
    onError: vi.fn(),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const model: SheetInput = {
  name: "Seren",
  days: 7,
  editable: true,
  tiles: [],
  staff: { hirelings: 0, defenders: 0, defenderMax: 0 },
  level: 5,
  chosen: { basic: 0, special: 0 },
  advancement: { basic: { 5: 2 }, special: { 5: 2 } },
};

describe("drawSheet", () => {
  it("draws the model and wires the summary's buttons", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const d = deps();
    const section = new FakeSection();

    // Act
    drawSheet(section, character, model, d);
    section.click({ ibOpenBastion: "" });
    section.click({ ibStepPay: "e1" });
    section.click({ ibStepMaintain: "" });
    section.click({ ibStepAnswer: "" });
    await flush();

    // Assert
    expect(section.innerHTML).toContain("immersive-bastions.sheet.start.title");
    expect(d.openBastion).toHaveBeenCalledWith(character.uuid);
    expect(d.openBastion).toHaveBeenCalledWith(character.uuid, "overview");
    expect(d.pay).toHaveBeenCalledWith(character, "e1");
    expect(d.maintain).toHaveBeenCalledWith(character);
  });

  it("asks before Maintain when it can't be taken back", async () => {
    // Arrange: the owner says no
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const confirm = vi.fn(() => Promise.resolve(false));
    const d = { ...deps(), changeOrders: () => false, confirm };
    const section = new FakeSection();

    // Act
    drawSheet(section, character, model, d);
    section.click({ ibStepMaintain: "" });
    await flush();

    // Assert
    expect(confirm).toHaveBeenCalledOnce();
    expect(d.maintain).not.toHaveBeenCalled();
  });

  it("opens the Bastion window at a facility from its tile", () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const d = deps();
    const section = new FakeSection();

    // Act
    drawSheet(section, character, model, d);
    section.click({ ibTile: "f1" });

    // Assert
    expect(d.openBastion).toHaveBeenCalledWith(
      character.uuid,
      "facilities",
      "f1",
    );
  });

  it("opens the Bastion window's guide from How bastions work", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const d = deps();
    const section = new FakeSection();

    drawSheet(section, character, model, d);
    section.click({ ibOpenGuide: "" });

    expect(d.openBastion).toHaveBeenCalledWith(character.uuid, "guide");
  });

  it("gives an idle facility an order through dnd5e's own use", () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    const use = vi.fn(() => Promise.resolve());
    Object.assign(facility, { use });
    const section = new FakeSection();

    // Act
    drawSheet(section, character, model, deps());
    section.click({ ibStepOrder: facility.id });

    // Assert
    expect(use).toHaveBeenCalledWith({ chooseActivity: true });
  });

  it("wires a section once however often it is drawn, and skips the same HTML", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const section = new FakeSection();
    const d = deps();

    drawSheet(section, character, model, d);
    drawSheet(section, character, model, d);
    drawSheet(section, character, { ...model, name: "Other" }, d);
    section.click({ ibOpenBastion: "" });

    expect(section.clicks).toHaveLength(1);
    expect(d.openBastion).toHaveBeenCalledTimes(1);
  });

  it("ignores clicks outside its buttons and reports a failed request", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const d = {
      ...deps(),
      pay: vi.fn(() => Promise.reject(new Error("offline"))),
    };
    const section = new FakeSection();
    drawSheet(section, character, model, d);

    // Act
    for (const fn of section.clicks) fn({ target: { closest: () => null } });
    section.click({ ibStepPay: "e1" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(d.onError).toHaveBeenCalledTimes(1);
    expect(d.openBastion).not.toHaveBeenCalled();
  });
});
