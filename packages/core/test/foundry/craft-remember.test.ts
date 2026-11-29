import { describe, expect, it, vi } from "vitest";
import { craftRememberer } from "../../src/foundry/craft-remember.ts";

function store(initial: unknown) {
  let value = initial;
  return {
    register: vi.fn(),
    get: vi.fn(() => value),
    set: vi.fn((_ns: string, _key: string, next: unknown) => {
      value = next;
      return Promise.resolve(next);
    }),
  };
}

describe("craftRememberer", () => {
  it("adds the room type to the item in the hidden setting", async () => {
    const settings = store({ "id:widget": ["smithy"] });
    await craftRememberer(settings)("id:widget", "workshop");
    expect(settings.set).toHaveBeenCalledWith(
      "immersive-bastions",
      "craftAllowed",
      { "id:widget": ["smithy", "workshop"] },
    );
  });

  it("writes nothing when the item is already remembered", async () => {
    const settings = store({ "id:widget": ["smithy"] });
    await craftRememberer(settings)("id:widget", "smithy");
    expect(settings.set).not.toHaveBeenCalled();
  });

  it("starts from nothing when the setting is unreadable", async () => {
    const settings = store("junk");
    await craftRememberer(settings)("id:widget", "smithy");
    expect(settings.set).toHaveBeenCalledWith(
      "immersive-bastions",
      "craftAllowed",
      { "id:widget": ["smithy"] },
    );
  });
});
