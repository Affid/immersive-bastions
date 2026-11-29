import { describe, expect, it } from "vitest";
import {
  installRestDialog,
  readDialogChoice,
  restDialogView,
  restFieldsetHtml,
} from "../../src/foundry/rest-dialog.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function owner(subtype = "sacristy") {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, subtype);
  Object.assign(character.system, {
    spells: { spell1: { value: 0, max: 2 }, spell2: { value: 1, max: 3 } },
  });
  const bastion = await ensureStorage(world, character);
  return { world, character, facility, bastion };
}

describe("restDialogView", () => {
  it("offers the box, ticked at home, and the Sacristy's levels on a short rest", async () => {
    // Arrange
    const ctx = await owner();

    // Act
    const short = restDialogView(ctx.character, "short", ctx.world.port);
    const long = restDialogView(ctx.character, "long", ctx.world.port);

    // Assert
    expect(short).toEqual({ atBastion: true, slots: [1, 2] });
    expect(long).toEqual({ atBastion: true, slots: [] });
  });

  it("unticks the box for an owner away, and hides a used Sacristy", async () => {
    const ctx = await owner();
    await ctx.bastion.setFlag(M, "presence", {
      away: true,
      canCommunicate: true,
    });
    await ctx.bastion.setFlag(M, "restMarks", {
      workshop: false,
      sacristy: true,
    });
    expect(restDialogView(ctx.character, "short", ctx.world.port)).toEqual({
      atBastion: false,
      slots: [],
    });
  });

  it("offers nothing without a bastion or a room that gives anything", async () => {
    const ctx = await owner("pub");
    expect(
      restDialogView(ctx.character, "long", ctx.world.port),
    ).toBeUndefined();
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "sanctum");
    expect(restDialogView(character, "long", world.port)).toBeUndefined();
  });
});

describe("restFieldsetHtml", () => {
  it("draws the box and the levels, the highest chosen", () => {
    const html = restFieldsetHtml({ atBastion: true, slots: [1, 3] }, l);
    expect(html).toContain(`name="${M}.atBastion" checked`);
    expect(html).toContain(`name="${M}.slot"`);
    expect(html).toContain('<option value="3" selected>');
    expect(html).toContain('<option value="1">');
  });

  it("leaves out the list with no spent slot, and the tick when away", () => {
    const html = restFieldsetHtml({ atBastion: false, slots: [] }, l);
    expect(html).not.toContain("checked");
    expect(html).not.toContain("<select");
  });
});

describe("readDialogChoice", () => {
  it("reads the box and the slot from the rest's config", () => {
    expect(readDialogChoice({ [M]: { atBastion: true, slot: "3" } })).toEqual({
      atBastion: true,
      slot: 3,
    });
    expect(readDialogChoice({ [M]: { atBastion: false } })).toEqual({
      atBastion: false,
      slot: null,
    });
    expect(readDialogChoice({})).toEqual({ atBastion: null, slot: null });
    expect(readDialogChoice({ [M]: { atBastion: "x", slot: "9" } })).toEqual({
      atBastion: null,
      slot: null,
    });
    expect(readDialogChoice(undefined)).toEqual({
      atBastion: null,
      slot: null,
    });
  });
});

describe("installRestDialog", () => {
  it("adds the fieldset to the dialog's content, and keeps the player's choice on a redraw", async () => {
    // Arrange
    const ctx = await owner();
    let hook: ((app: unknown, element: unknown) => void) | undefined;
    installRestDialog({
      hooks: {
        on: (name, fn) => {
          if (name === "renderBaseRestDialog") hook = fn as typeof hook;
          return 1;
        },
      },
      port: ctx.world.port,
    });
    const listeners = new Map<string, (event: { target: unknown }) => void>();
    const inserted: string[] = [];
    const section = {
      insertAdjacentHTML: (_where: string, html: string) => inserted.push(html),
    };
    const element = {
      querySelector: (selector: string) =>
        selector === "section.flexcol" ? section : null,
      addEventListener: (
        name: string,
        fn: (event: { target: unknown }) => void,
      ) => listeners.set(name, fn),
    };
    const app = { actor: ctx.character, config: { type: "short" } };

    // Act
    hook?.(app, element);
    listeners.get("change")?.({
      target: { name: `${M}.atBastion`, type: "checkbox", checked: false },
    });
    listeners.get("change")?.({
      target: { name: `${M}.slot`, value: "1" },
    });
    hook?.(app, element);
    hook?.({ actor: { type: "group" }, config: { type: "long" } }, element);

    // Assert
    expect(inserted).toHaveLength(2);
    expect(inserted[0]).toContain("checked");
    expect(inserted[1]).not.toContain(`name="${M}.atBastion" checked`);
    expect(inserted[1]).toContain('<option value="1" selected>');
  });
});
