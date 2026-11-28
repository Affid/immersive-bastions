import { describe, expect, it } from "vitest";
import { lookUpdate, readLook } from "../../src/domain/preset-look.ts";

const tileData = {
  _id: "t1",
  x: 100,
  hidden: false,
  alpha: 0.8,
  texture: { src: "maps/forge-hot.webp", anchorX: 0.5 },
  flags: {},
};

const lightData = {
  hidden: true,
  x: 4,
  config: {
    bright: 10,
    dim: 20,
    color: "#ff8800",
    alpha: 0.5,
    luminosity: 0.5,
    animation: { type: "torch", speed: 5, intensity: 5, reverse: false },
  },
};

describe("readLook", () => {
  it("keeps only the fields a preset records, shaped like the document", () => {
    expect(readLook("Tile", tileData)).toEqual({
      hidden: false,
      alpha: 0.8,
      texture: { src: "maps/forge-hot.webp" },
    });
    expect(readLook("AmbientLight", lightData)).toEqual({
      hidden: true,
      config: {
        bright: 10,
        dim: 20,
        color: "#ff8800",
        alpha: 0.5,
        animation: { type: "torch", speed: 5, intensity: 5 },
      },
    });
  });

  it("records a sound's file and volume, a door's state and a drawing's text", () => {
    expect(
      readLook("AmbientSound", { hidden: false, path: "a.ogg", volume: 0.4 }),
    ).toEqual({ hidden: false, path: "a.ogg", volume: 0.4 });
    expect(readLook("Wall", { door: 1, ds: 2, c: [0, 0, 1, 1] })).toEqual({
      ds: 2,
    });
    expect(readLook("Drawing", { hidden: true, text: "Forge" })).toEqual({
      hidden: true,
      text: "Forge",
    });
  });

  it("accepts an empty image, colour or animation", () => {
    expect(
      readLook("Tile", { hidden: false, alpha: 1, texture: { src: null } }),
    ).toEqual({ hidden: false, alpha: 1, texture: { src: null } });
    expect(
      readLook("AmbientLight", {
        ...lightData,
        config: {
          ...lightData.config,
          color: null,
          animation: { type: null, speed: 0, intensity: 1 },
        },
      })?.config,
    ).toMatchObject({ color: null, animation: { type: null } });
  });

  it("reads a drawing without text as empty, and a missing file as none", () => {
    // Foundry's Drawing tool leaves `text` unset until the GM types some.
    expect(readLook("Drawing", { hidden: false })).toEqual({
      hidden: false,
      text: "",
    });
    expect(readLook("Tile", { hidden: false, alpha: 1, texture: {} })).toEqual({
      hidden: false,
      alpha: 1,
      texture: { src: null },
    });
    expect(readLook("AmbientSound", { hidden: true, volume: 0.5 })).toEqual({
      hidden: true,
      path: null,
      volume: 0.5,
    });
  });

  it("refuses values of the wrong kind or out of range", () => {
    expect(readLook("Tile", { ...tileData, alpha: 2 })).toBeUndefined();
    expect(readLook("Tile", { ...tileData, hidden: "no" })).toBeUndefined();
    expect(
      readLook("Tile", { ...tileData, texture: { src: "x".repeat(1025) } }),
    ).toBeUndefined();
    expect(readLook("Wall", { ds: 3 })).toBeUndefined();
    expect(
      readLook("AmbientLight", {
        ...lightData,
        config: { ...lightData.config, color: "red" },
      }),
    ).toBeUndefined();
    expect(
      readLook("AmbientLight", {
        ...lightData,
        config: { ...lightData.config, bright: Number.POSITIVE_INFINITY },
      }),
    ).toBeUndefined();
    expect(
      readLook("AmbientLight", {
        ...lightData,
        config: {
          ...lightData.config,
          animation: { type: "torch", speed: 11, intensity: 5 },
        },
      }),
    ).toBeUndefined();
    expect(
      readLook("Drawing", { hidden: false, text: "x".repeat(2001) }),
    ).toBeUndefined();
    expect(readLook("AmbientSound", null)).toBeUndefined();
  });
});

describe("lookUpdate", () => {
  it("lists only what differs, as dotted paths", () => {
    // Arrange
    const target = readLook("Tile", tileData);
    const current = readLook("Tile", {
      ...tileData,
      hidden: true,
      texture: { src: "maps/forge-cold.webp" },
    });

    // Act
    const update = target && current && lookUpdate("Tile", target, current);

    // Assert
    expect(update).toEqual({
      hidden: false,
      "texture.src": "maps/forge-hot.webp",
    });
  });

  it("reaches into a light's animation", () => {
    const target = readLook("AmbientLight", lightData);
    const current = readLook("AmbientLight", {
      ...lightData,
      config: {
        ...lightData.config,
        animation: { type: null, speed: 5, intensity: 5 },
      },
    });

    expect(
      target && current && lookUpdate("AmbientLight", target, current),
    ).toEqual({ "config.animation.type": "torch" });
  });

  it("leaves a field the GM changed by hand since the last preset", () => {
    // Arrange: working opened the door, then the GM locked it
    const idle = { ds: 0 };
    const working = { ds: 1 };

    // Act and assert
    expect(lookUpdate("Wall", idle, { ds: 2 }, working)).toBeUndefined();
    expect(lookUpdate("Wall", idle, { ds: 1 }, working)).toEqual({ ds: 0 });
  });

  it("changes only the fields still as the last preset left them", () => {
    const target = { hidden: false, alpha: 1, texture: { src: "hot.webp" } };
    const previous = { hidden: true, alpha: 1, texture: { src: "cold.webp" } };
    const current = { hidden: true, alpha: 1, texture: { src: "gm.webp" } };

    expect(lookUpdate("Tile", target, current, previous)).toEqual({
      hidden: false,
    });
  });

  it("is undefined when nothing differs", () => {
    const look = readLook("Wall", { door: 1, ds: 1 });

    expect(look && lookUpdate("Wall", look, look)).toBeUndefined();
  });

  it("writes every recorded field when the current look is unknown", () => {
    const look = readLook("AmbientSound", {
      hidden: true,
      path: "b.ogg",
      volume: 1,
    });

    expect(look && lookUpdate("AmbientSound", look, undefined)).toEqual({
      hidden: true,
      path: "b.ogg",
      volume: 1,
    });
  });
});
