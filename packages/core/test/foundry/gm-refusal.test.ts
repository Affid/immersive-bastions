import { describe, expect, it } from "vitest";
import {
  isTransportRefusal,
  refusalText,
} from "../../src/foundry/gm-refusal.ts";
import { fakeWorld } from "../fakes.ts";

describe("refusalText", () => {
  it("says the GM's client is busy in its own words", () => {
    const { port } = fakeWorld();
    expect(refusalText("busy", port)).toContain("gm.refused.busy");
    expect(isTransportRefusal("busy")).toBe(false);
  });

  it("reads an unknown code as a failure", () => {
    const { port } = fakeWorld();
    expect(refusalText("odd", port, "Smithy")).toBe(
      'immersive-bastions.gm.refused.failed {"facility":"Smithy"}',
    );
  });
});
