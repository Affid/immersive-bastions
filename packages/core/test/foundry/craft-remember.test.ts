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
    await craftRememberer(settings, vi.fn())("id:widget", "workshop");
    expect(settings.set).toHaveBeenCalledWith(
      "immersive-bastions",
      "craftAllowed",
      { "id:widget": ["smithy", "workshop"] },
    );
  });

  it("writes nothing when the item is already remembered", async () => {
    const settings = store({ "id:widget": ["smithy"] });
    await craftRememberer(settings, vi.fn())("id:widget", "smithy");
    expect(settings.set).not.toHaveBeenCalled();
  });

  it("starts from nothing when the setting is unreadable", async () => {
    const settings = store("junk");
    await craftRememberer(settings, vi.fn())("id:widget", "smithy");
    expect(settings.set).toHaveBeenCalledWith(
      "immersive-bastions",
      "craftAllowed",
      { "id:widget": ["smithy"] },
    );
  });
});

describe("craftRememberer's limits", () => {
  it("tells the GM when the setting is full and keeps nothing new", async () => {
    const full = Object.fromEntries(
      Array.from({ length: 500 }, (_, i) => [
        `id:item-${String(i)}`,
        ["smithy"],
      ]),
    );
    const settings = store(full);
    const onFull = vi.fn();
    await craftRememberer(settings, onFull)("id:one-more", "smithy");
    expect(onFull).toHaveBeenCalledOnce();
    expect(settings.set).not.toHaveBeenCalled();
  });

  it("keeps both of two quick Accepts", async () => {
    const settings = store({});
    const remember = craftRememberer(settings, vi.fn());
    await Promise.all([
      remember("id:widget", "smithy"),
      remember("id:gadget", "workshop"),
    ]);
    expect(settings.get()).toEqual({
      "id:widget": ["smithy"],
      "id:gadget": ["workshop"],
    });
  });
});
